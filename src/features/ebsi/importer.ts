// EBSi 링크 → 시험지 자동 등록 (양식 없이). docs/DECISIONS.md "빠른 가져오기"
// 문제지: 받기 → 과목(파일 이름)·학년·제목(첫 페이지) → 자동 인식 → 저장. 빠진 번호가 있어도 저장하고 표시만 한다.
// 정답: 같은 회차·과목의 해설/정답 PDF 첫 쪽 정답표를 읽는다.
import { db, newId, requestPersistentStorage } from '../../db/db';
import type { Exam, ExamSource } from '../../db/types';
import { detectEdition, examSubject, hasFormat, subjectFor, withQuestionCount, type ExamFormat, type Level, type SubjectDef, type SubjectId } from '../../config/subjects';
import { electivesInPdf, preparePdf, runDetection } from '../../register/prepare';
import { loadPdf } from '../../pdf/pdf';
import { extractPdfText } from '../../pdf/extractText';
import { fetchEbsiPdf } from './ebsi';
import { groupKeyOf, groupTitle, isElectiveEra, type EbsiFile, type EbsiGroup } from './catalog';
import { parseAnswerTable } from './answers';

export interface ImportPrefs {
  /** 선택과목형(고3, 2027학년도까지)에서 풀 선택과목 */
  electives: Partial<Record<SubjectId, string>>;
}

const PREFS_KEY = 'importPrefs';
export async function loadPrefs(): Promise<ImportPrefs> {
  const row = await db.settings.get(PREFS_KEY);
  return (row?.value as ImportPrefs | undefined) ?? { electives: {} };
}
export async function savePrefs(p: ImportPrefs) {
  await db.settings.put({ key: PREFS_KEY, value: p });
}

/** 이 묶음을 가져오려면 선택과목을 정해야 하는가 */
export function needsElective(g: Pick<EbsiGroup, 'subject' | 'date' | 'level'>): boolean {
  return !!g.subject && hasFormat(g.subject) && isElectiveEra(g);
}

export class ImportError extends Error {}

export interface ImportResult {
  examId: string;
  title: string;
  /** 이미 가져온 시험지 */
  existed: boolean;
  missing: number[];
  /** 읽은 정답 수 (못 읽었으면 0) */
  answers: number;
  questionCount: number;
  pointsTotal: number;
  fullScore: number;
  /** 기본과 다른 판이면 그 이름 ('2015 개정') */
  edition?: string;
}

const editionLabel = (s: SubjectDef) => s.editions?.find((e) => e.questionCount === s.questionCount)?.label;

/** 이미 가져온 시험지 (같은 문제지 주소) */
export async function findImported(url: string): Promise<Exam | undefined> {
  return db.exams.filter((e) => e.source?.questionUrl === url).first();
}

/** 같은 회차·과목의 시험지 (정답·해설만 보낸 경우 연결할 곳) */
export async function findByGroupKey(key: string): Promise<Exam | undefined> {
  return db.exams.filter((e) => groupKeyOf(e.source?.questionUrl) === key).first();
}

const order: Record<EbsiFile['docType'], number> = { answer: 0, commentary: 1, other: 2, question: 3 };

function answerOpt(subject: SubjectDef, elective: string | undefined) {
  const el = elective ? subject.electives.find((e) => e.id === elective) : undefined;
  return subject.electiveRange && el
    ? { from: 1, to: subject.electiveRange.from - 1, typeOf: subject.questionType, elective: { label: el.label, ...subject.electiveRange } }
    : { from: 1, to: subject.questionCount, typeOf: subject.questionType };
}

/** 해설 PDF 한 개(파일)의 앞 2쪽에서 정답표를 읽는다. 해설 첫 페이지 맨 위에 정답표가 있다. */
export async function readAnswersFromPdf(pdf: Blob, subject: SubjectDef, elective: string | undefined): Promise<Record<number, number> | null> {
  const doc = await loadPdf(new Uint8Array(await pdf.arrayBuffer()));
  try {
    const text = await extractPdfText(doc, undefined, 2);
    return parseAnswerTable(text, answerOpt(subject, elective));
  } finally {
    void doc.loadingTask.destroy();
  }
}

/** 해설·정답 PDF들에서 정답표를 찾는다. 처음 읽히는 파일의 결과를 쓴다. */
export async function readAnswers(
  files: EbsiFile[],
  subject: SubjectDef,
  elective: string | undefined,
  onMsg?: (m: string) => void,
  signal?: AbortSignal,
): Promise<{ answers: Record<number, number>; from: EbsiFile } | null> {
  for (const f of [...files].sort((a, b) => order[a.docType] - order[b.docType])) {
    onMsg?.('정답표 찾는 중…');
    try {
      const file = await fetchEbsiPdf(f.url, undefined, signal);
      const a = await readAnswersFromPdf(file, subject, elective);
      if (a) return { answers: a, from: f };
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      // 이 파일은 건너뛰고 다음 후보
    }
  }
  return null;
}

function sourceLinks(files: EbsiFile[], answersFrom?: EbsiFile): Pick<ExamSource, 'answerUrl' | 'commentaryUrl'> {
  const out: Pick<ExamSource, 'answerUrl' | 'commentaryUrl'> = {};
  for (const f of files) {
    if (f.docType === 'commentary' && !out.commentaryUrl) out.commentaryUrl = f.url;
    else if (f.docType === 'answer' && !out.answerUrl) out.answerUrl = f.url;
  }
  // 정답을 읽은 파일은 해설로 둔다 (정답표는 해설 첫 페이지에 있다)
  if (answersFrom && !out.answerUrl && !out.commentaryUrl) out.commentaryUrl = answersFrom.url;
  return out;
}

export async function importGroup(g: EbsiGroup, prefs: ImportPrefs, onMsg: (m: string) => void, signal?: AbortSignal): Promise<ImportResult> {
  if (!g.question) throw new ImportError('문제지가 없습니다.');
  if (!g.subject) throw new ImportError(`${g.subjectLabel}은(는) 아직 앱에서 응시할 수 없습니다. [앱에서 보기]로 열 수 있습니다.`);
  const existing = await findImported(g.question.url);
  if (existing) {
    const s = examSubject(existing)!;
    return {
      examId: existing.id,
      title: existing.title,
      existed: true,
      missing: existing.detection.missing,
      answers: Object.keys(existing.answerKey ?? {}).length,
      questionCount: s.questionCount,
      pointsTotal: existing.questions.reduce((a, q) => a + q.points, 0),
      fullScore: s.fullScore,
      edition: editionLabel(s),
    };
  }

  const file = await fetchEbsiPdf(g.question.url, (d, t) => onMsg(`문제지 받는 중… ${t ? Math.round((d / t) * 100) + '%' : ''}`), signal);
  const prep = await preparePdf(file, () => onMsg('PDF 읽는 중…'));
  try {
    const subjectId = g.subject;
    const level: Level = prep.guessLevel ?? g.level ?? 3;
    let format: ExamFormat = 'common';
    if (hasFormat(subjectId)) format = prep.guessFormat ?? (level === 3 && isElectiveEra({ date: g.date, level }) ? 'elective' : 'common');
    const base = subjectFor(subjectId, format)!;
    let elective: string | undefined;
    if (base.electives.length) {
      elective = prefs.electives[subjectId];
      if (!elective) throw new ImportError(`${base.label} 선택과목을 먼저 골라 주세요.`);
      const found = electivesInPdf(prep, base);
      if (found.length && !found.includes(elective)) {
        const label = base.electives.find((e) => e.id === elective)?.label;
        throw new ImportError(`이 문제지에서 ${label} 페이지를 찾지 못했습니다.`);
      }
    }
    onMsg('문항 찾는 중…');
    const { result, method } = await runDetection(prep, base, elective, (p) => onMsg(p.phase === 'ocr' || p.phase === 'ocr-load' ? '스캔 페이지 글자 인식 중…' : '문항 찾는 중…'));
    const questions = [...result.questions].sort((a, b) => a.no - b.no);
    // 2015 개정 고1 통합사회·과학처럼 문항 수가 다른 판이면 그 문항 수로 본다.
    const edition = detectEdition(base, questions);
    const subject = edition ? withQuestionCount(base, edition) : base;
    const found = new Set(questions.map((q) => q.no));
    const missing: number[] = [];
    for (let n = 1; n <= subject.questionCount; n++) if (!found.has(n)) missing.push(n);

    const ans = g.extras.length ? await readAnswers(g.extras, subject, elective, onMsg, signal) : null;

    onMsg('저장 중…');
    await requestPersistentStorage();
    const exam: Exam = {
      id: newId(),
      subject: subjectId,
      title: prep.guessTitle ? `${prep.guessTitle} ${subject.label}` : `${groupTitle(g)} ${subject.label}`,
      elective,
      level,
      format,
      questionCount: edition,
      createdAt: Date.now(),
      pdf: new Blob([await prep.file.arrayBuffer()], { type: 'application/pdf' }),
      pageCount: prep.pageSizes.length,
      pages: result.pages,
      timeLimitMin: subject.timeLimitMin,
      questions,
      sets: result.sets,
      answerKey: ans ? ans.answers : undefined,
      detection: { method: questions.length === 0 ? 'manual' : method, missing },
      source: { provider: 'EBSI', questionUrl: g.question.url, fetchedAt: Date.now(), ...sourceLinks(g.extras, ans?.from) },
    };
    await db.exams.add(exam);
    return {
      examId: exam.id,
      title: exam.title,
      existed: false,
      missing,
      answers: ans ? Object.keys(ans.answers).length : 0,
      questionCount: subject.questionCount,
      pointsTotal: questions.reduce((a, q) => a + q.points, 0),
      fullScore: subject.fullScore,
      edition: editionLabel(subject),
    };
  } finally {
    void prep.doc.loadingTask.destroy();
  }
}

/** 이미 있는 시험지에 정답·해설 링크를 붙이고, 정답이 비어 있으면 정답표를 읽어 넣는다. */
export async function attachExtras(exam: Exam, files: EbsiFile[], onMsg: (m: string) => void, signal?: AbortSignal, replace = false): Promise<{ answers: number; read: boolean }> {
  const subject = examSubject(exam)!;
  let answerKey = exam.answerKey;
  let from: EbsiFile | undefined;
  if (replace || !answerKey || !Object.keys(answerKey).length) {
    const r = await readAnswers(files, subject, exam.elective, onMsg, signal);
    if (r) {
      answerKey = r.answers;
      from = r.from;
    }
  }
  const source: ExamSource = { provider: exam.source?.provider ?? 'USER_IMPORT', ...exam.source, ...sourceLinks(files, from) };
  await db.exams.update(exam.id, { source, answerKey });
  return { answers: Object.keys(answerKey ?? {}).length, read: !!from };
}
