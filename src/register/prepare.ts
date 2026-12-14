// 시험지 등록: PDF 읽기 → (텍스트 레이어) → 자동 인식 → 필요하면 OCR 폴백. SPEC 3-2, 4-1.
import { getPageSizes, loadPdf, type PageSize, type PDFDocumentProxy } from '../pdf/pdf';
import { extractPdfText } from '../pdf/extractText';
import { ocrPdf } from '../pdf/ocr';
import { analyzeLayout, detectRegions, type DetectResult } from '../engine/detectRegions';
import type { PageText } from '../engine/text';
import { enabledSubjects, hasFormat, type ExamFormat, type Level, type SubjectDef, type SubjectId } from '../config/subjects';

export interface PreparedPdf {
  file: File;
  doc: PDFDocumentProxy;
  pageSizes: PageSize[];
  text: PageText[];
  /** 텍스트 레이어에 글자가 있는가 */
  hasText: boolean;
  guessSubject?: SubjectId;
  guessTitle?: string;
  guessLevel?: Level;
  guessFormat?: ExamFormat;
}

export type Progress = { phase: 'read' | 'text' | 'ocr-load' | 'ocr' | 'detect'; done: number; total: number };

const compact = (s: string) => s.replace(/\s+/g, '');

export interface FirstPageGuess {
  subject?: SubjectId;
  title?: string;
  level?: Level;
  format?: ExamFormat;
}

export function guessFromFirstPage(text: PageText | undefined): FirstPageGuess {
  if (!text) return {};
  const all = text.items.map((i) => i.str).join(' ');
  const c = compact(all);
  // 제목("수학 영역")은 그림인 경우가 많아서 "제 2 교시"도 본다.
  const period = /제(\d)교시/.exec(c);
  const head0 = compact(text.items.filter((i) => i.y < 0.2).map((i) => i.str).join(''));
  const marks = (s: SubjectDef) => s.keywords ?? [`${s.label}영역`];
  // 머리글에서 먼저 찾고, 없으면 첫 페이지 전체. 교시는 그 교시 과목이 하나뿐일 때만 쓴다 (4교시는 탐구·한국사 여럿).
  const byPeriod = period ? enabledSubjects.filter((s) => s.period === Number(period[1])) : [];
  const subject = (enabledSubjects.find((s) => marks(s).some((k) => head0.includes(k))) ??
    enabledSubjects.find((s) => marks(s).some((k) => c.includes(k))) ??
    (byPeriod.length === 1 ? byPeriod[0] : undefined))?.id as SubjectId | undefined;
  let title: string | undefined;
  const flat = all.replace(/\s+/g, ' ');
  const m = /(\d{4})\s*학년도.*?(\d{1,2})\s*월\s*(모의평가|모의고사|학력평가|전국연합학력평가)/.exec(flat);
  if (m) title = `${m[1]} ${m[2]}월 ${m[3] === '모의평가' ? '모평' : m[3]}`;
  else if (/(\d{4})\s*학년도\s*대학수학능력시험\s*문제지/.test(flat)) title = `${/(\d{4})/.exec(flat)![1]} 수능`;

  // 학년: "고1", "1학년". 없으면 고3(평가원 모평·수능)
  // 본문 속 글자와 헷갈리지 않게 페이지 위쪽 머리글에서만 찾는다.
  const head = compact(text.items.filter((i) => i.y < 0.2).map((i) => i.str).join(''));
  const lv = /고([123])(?!\d)/.exec(head) ?? /([123])학년(?!도)/.exec(head);
  const level = (lv ? Number(lv[1]) : undefined) as Level | undefined;
  // 학평 제목: "2025년 3월 고1 전국연합학력평가"
  const hm = /(\d{4})\s*(?:년|학년도)\s*(\d{1,2})\s*월\s*고?\s*([123])?.*?(전국연합)?학력평가/.exec(flat);
  if (!title && hm) title = `${hm[1]} ${hm[2]}월${level ? ` 고${level}` : ''} 학평`;
  // 학년도: "2028학년도" 그대로, "2027년 … 학력평가"면 다음 해 학년도
  const hy = /(\d{4})\s*학년도/.exec(flat);
  const schoolYear = hy ? Number(hy[1]) : hm ? Number(hm[1]) + 1 : undefined;
  let format: ExamFormat | undefined;
  if (subject && !hasFormat(subject)) format = 'common';
  else if ((level && level < 3) || (schoolYear && schoolYear >= 2028)) format = 'common';
  else if (schoolYear) format = 'elective';
  return { subject, title, level, format };
}

export async function preparePdf(file: File, onProgress?: (p: Progress) => void): Promise<PreparedPdf> {
  onProgress?.({ phase: 'read', done: 0, total: 1 });
  const doc = await loadPdf(new Uint8Array(await file.arrayBuffer()));
  const pageSizes = await getPageSizes(doc);
  const text = await extractPdfText(doc, (done, total) => onProgress?.({ phase: 'text', done, total }));
  const chars = text.reduce((a, p) => a + p.items.reduce((b, i) => b + i.str.trim().length, 0), 0);
  const g = guessFromFirstPage(text[0]);
  return { file, doc, pageSizes, text, hasText: chars > 50, guessSubject: g.subject, guessTitle: g.title, guessLevel: g.level, guessFormat: g.format };
}

/** 텍스트 레이어에서 찾은 선택과목 (스캔 PDF면 빈 배열) */
export function electivesInPdf(prep: PreparedPdf, subject: SubjectDef): string[] {
  if (!prep.hasText || !subject.electives.length) return [];
  return [...new Set(analyzeLayout(prep.text, subject).map((l) => l.elective).filter((e): e is string => !!e))];
}

export async function runDetection(
  prep: PreparedPdf,
  subject: SubjectDef,
  elective: string | undefined,
  onProgress?: (p: Progress) => void,
): Promise<{ result: DetectResult; method: 'text' | 'ocr' }> {
  onProgress?.({ phase: 'detect', done: 0, total: 1 });
  let result = detectRegions(prep.text, { subject, elective });
  // 2순위: 텍스트 레이어가 비었거나 인식된 문항이 50% 미만이면 OCR (SPEC 4-1)
  if (!prep.hasText || result.questions.length < subject.questionCount * 0.5) {
    const ocrText = await ocrPdf(prep.doc, (done, total, phase) =>
      onProgress?.({ phase: phase === 'load' ? 'ocr-load' : 'ocr', done, total }),
    );
    const ocrResult = detectRegions(ocrText, { subject, elective, ocr: true });
    if (ocrResult.questions.length > result.questions.length) return { result: ocrResult, method: 'ocr' };
  }
  return { result, method: 'text' };
}

export const progressLabel = (p: Progress) => {
  switch (p.phase) {
    case 'read':
      return 'PDF 여는 중…';
    case 'text':
      return `글자 정보 읽는 중 ${p.done}/${p.total}`;
    case 'detect':
      return '문항 찾는 중…';
    case 'ocr-load':
      return 'OCR 준비 중… (처음 한 번 약 16MB 내려받음)';
    case 'ocr':
      return `스캔 페이지 글자 인식 중 ${p.done}/${p.total}`;
  }
};
