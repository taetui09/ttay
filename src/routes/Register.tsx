// SPEC 3-2 시험지 등록: PDF 업로드 → 과목·제목·선택과목 → 자동 인식 → 확인 → (선택) 정답·배점 → 저장
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { db, newId, requestPersistentStorage } from '../db/db';
import type { Exam, PassageSet, Question } from '../db/types';
import { detectEdition, enabledSubjects, FORMAT_LABEL, hasFormat, LEVELS, subjectFor, withQuestionCount, type ExamFormat, type Level, type SubjectId } from '../config/subjects';
import { electivesInPdf, preparePdf, progressLabel, runDetection, type PreparedPdf, type Progress } from '../register/prepare';
import { RegionEditor } from '../components/RegionEditor';
import { AnswerPointsEditor } from '../components/AnswerPointsEditor';
import { fetchEbsiPdf, fetchErrorText, isEbsiPdfUrl, parseEbsiPdfUrl } from '../features/ebsi/ebsi';
import { readAnswersFromPdf } from '../features/ebsi/importer';

type Step = 'form' | 'detecting' | 'review' | 'answers';
const NO_ELECTIVE = '';

export default function Register() {
  const nav = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>('form');
  const [prep, setPrep] = useState<PreparedPdf | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState('');
  const [subjectId, setSubjectId] = useState<SubjectId | ''>('');
  const [title, setTitle] = useState('');
  const [elective, setElective] = useState<string | null>(null);
  const [level, setLevel] = useState<Level>(3);
  const [format, setFormat] = useState<ExamFormat>('elective');
  const [method, setMethod] = useState<'text' | 'ocr'>('text');
  const [pages, setPages] = useState<number[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [sets, setSets] = useState<PassageSet[]>([]);
  const [answerKey, setAnswerKey] = useState<Record<number, number>>({});
  const [saving, setSaving] = useState(false);
  const ansFileRef = useRef<HTMLInputElement>(null);
  const [ansBusy, setAnsBusy] = useState(false);
  const [ansMsg, setAnsMsg] = useState('');
  // 학교 기출·기타: 시험 시간·문항 수를 직접 정한다
  const [customMin, setCustomMin] = useState('50');
  const [customCount, setCustomCount] = useState('25');
  // EBSi 원문 링크로 들어온 경우 (/exams/new?src=…)
  const [params] = useSearchParams();
  const srcParam = params.get('src') ?? '';
  const srcUrl = isEbsiPdfUrl(srcParam) ? srcParam.trim() : '';
  const [download, setDownload] = useState('');
  /** 지금 PDF가 EBSi 링크에서 온 것인가 (그 뒤 파일을 직접 고르면 비움) */
  const [linkUsed, setLinkUsed] = useState('');

  useEffect(() => () => void prep?.doc.loadingTask.destroy(), [prep]);

  useEffect(() => {
    if (!srcUrl) return;
    const ac = new AbortController();
    setDownload('EBSi에서 받는 중…');
    fetchEbsiPdf(srcUrl, (d, t) => setDownload(`EBSi에서 받는 중… ${t ? Math.round((d / t) * 100) + '%' : `${(d / 1048576).toFixed(1)}MB`}`), ac.signal)
      .then((f) => {
        setDownload('');
        setLinkUsed(srcUrl);
        return pick(f);
      })
      .catch((e) => {
        if ((e as Error).name === 'AbortError') return;
        setDownload('');
        setError(fetchErrorText(e));
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcUrl]);

  const baseSubject = subjectId ? subjectFor(subjectId, format) : undefined;
  // 인식 결과가 2015 개정 고1 통합사회·과학(20문항)처럼 다른 판이면 그 문항 수·배점으로 본다.
  const edition = baseSubject ? detectEdition(baseSubject, questions) : undefined;
  const custom = !!baseSubject?.custom;
  const cMin = Math.round(Number(customMin));
  const cCount = Math.round(Number(customCount));
  const customOk = !custom || (cMin >= 1 && cMin <= 300 && cCount >= 1 && cCount <= 100);
  const subject = baseSubject && custom
    ? { ...withQuestionCount(baseSubject, customOk ? cCount : baseSubject.questionCount), timeLimitMin: customOk ? cMin : baseSubject.timeLimitMin }
    : baseSubject && edition ? withQuestionCount(baseSubject, edition) : baseSubject;
  const found = prep && subject ? electivesInPdf(prep, subject) : [];
  // 텍스트로 선택과목을 찾았으면 그중에서 고르게 하고, 스캔 PDF면 '없음'도 허용
  const electiveOptions = subject ? subject.electives.filter((e) => !prep?.hasText || found.includes(e.id)) : [];
  const needElective = !!subject && electiveOptions.length > 0;

  const pick = async (f: File) => {
    setError('');
    setPrep(null);
    try {
      const p = await preparePdf(f, setProgress);
      setPrep(p);
      if (p.guessSubject) setSubjectId(p.guessSubject);
      const lv = p.guessLevel ?? (srcUrl ? parseEbsiPdfUrl(srcUrl).level : undefined);
      setLevel(lv ?? 3);
      setFormat(p.guessFormat ?? (lv && lv < 3 ? 'common' : 'elective'));
      setTitle((t) => t || p.guessTitle || f.name.replace(/\.pdf$/i, ''));
      setElective(null);
    } catch (e) {
      setError(`PDF를 열 수 없습니다: ${(e as Error).message}`);
    } finally {
      setProgress(null);
    }
  };

  const canDetect = !!prep && !!subject && customOk && title.trim() !== '' && (!needElective || elective !== null);

  const detect = async () => {
    if (!prep || !subject) return;
    setStep('detecting');
    setError('');
    try {
      const { result, method } = await runDetection(prep, custom ? subject : (baseSubject ?? subject), elective || undefined, setProgress);
      setMethod(method);
      setPages(result.pages);
      setQuestions(result.questions);
      setSets(result.sets);
      setStep('review');
    } catch (e) {
      setError(`자동 인식 실패: ${(e as Error).message}. 박스를 직접 그려서 진행할 수 있습니다.`);
      setMethod('text');
      setPages(prep.pageSizes.map((_, i) => i));
      setQuestions([]);
      setSets([]);
      setStep('review');
    } finally {
      setProgress(null);
    }
  };

  const confirmReview = () => {
    const missing = subject!.questionCount - questions.length;
    if (missing > 0 && !confirm(`빠진 번호가 ${missing}개 있습니다. 그대로 진행할까요?\n(빠진 문항은 시간 분석에서 '미분류'로 처리됩니다)`)) return;
    setStep('answers');
  };

  const save = async (skipAnswers = false) => {
    if (!prep || !subject) return;
    setSaving(true);
    try {
      await requestPersistentStorage();
      const found = new Set(questions.map((q) => q.no));
      const missing: number[] = [];
      for (let n = 1; n <= subject.questionCount; n++) if (!found.has(n)) missing.push(n);
      const exam: Exam = {
        id: newId(),
        subject: subject.id as SubjectId,
        title: title.trim(),
        elective: elective || undefined,
        level,
        format,
        questionCount: custom ? subject.questionCount : edition,
        createdAt: Date.now(),
        pdf: new Blob([await prep.file.arrayBuffer()], { type: 'application/pdf' }),
        pageCount: prep.pageSizes.length,
        pages,
        timeLimitMin: subject.timeLimitMin,
        questions: [...questions].sort((a, b) => a.no - b.no),
        sets,
        answerKey: !skipAnswers && Object.keys(answerKey).length ? answerKey : undefined,
        detection: { method: questions.length === 0 ? 'manual' : method, missing },
        source: linkUsed ? { provider: 'EBSI', questionUrl: linkUsed, fetchedAt: Date.now() } : { provider: 'USER_IMPORT' },
      };
      await db.exams.add(exam);
      nav(`/exams/${exam.id}`, { replace: true });
    } catch (e) {
      setError(`저장 실패: ${(e as Error).message}`);
      setSaving(false);
    }
  };

  // ---------- 화면 ----------
  if ((step === 'review' || step === 'answers') && prep && subject) {
    return (
      <div className="take-screen">
        <header className="take-bar">
          <button className="bar-btn" onClick={() => setStep(step === 'answers' ? 'review' : 'form')}>‹ 이전</button>
          <div className="take-title">
            {step === 'review' ? '③ 인식 결과 확인' : '④ 정답·배점 (선택)'} <span className="muted">· {title}</span>
            {method === 'ocr' && <span className="muted"> · OCR로 인식</span>}
          </div>
          {step === 'review' ? (
            <button className="bar-btn primary" onClick={confirmReview}>확인</button>
          ) : (
            <>
              <button className="bar-btn" disabled={saving} onClick={() => save(true)}>건너뛰기</button>
              <button className="bar-btn primary" disabled={saving} onClick={() => save()}>{saving ? '저장 중…' : '저장'}</button>
            </>
          )}
        </header>
        {error && <p className="error banner">{error}</p>}
        {step === 'review' ? (
          <RegionEditor
            doc={prep.doc}
            pageSizes={prep.pageSizes}
            pages={pages}
            subject={subject}
            questions={questions}
            sets={sets}
            onChange={(q, s) => {
              setQuestions(q);
              setSets(s);
            }}
          />
        ) : (
          <div className="light-scroll">
            <div className="answers">
              <div className="url-row">
                <button className="big-btn" disabled={ansBusy} onClick={() => ansFileRef.current?.click()}>{ansBusy ? '읽는 중…' : '해설 PDF로 정답 채우기'}</button>
                <span className="muted small">{ansMsg || '해설 첫 페이지의 정답표를 읽어 아래 정답을 채웁니다. 해설 PDF는 저장하지 않습니다.'}</span>
              </div>
              <input
                ref={ansFileRef}
                type="file"
                accept="application/pdf,.pdf"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f || !subject) return;
                  setAnsBusy(true);
                  setAnsMsg('');
                  try {
                    const a = await readAnswersFromPdf(f, subject, elective || undefined);
                    if (a) {
                      setAnswerKey(a);
                      setAnsMsg(`정답 ${Object.keys(a).length}개를 읽었습니다. 확인 후 [저장]을 누르세요.`);
                    } else setAnsMsg('정답표를 찾지 못했습니다. 아래에서 직접 입력하세요.');
                  } catch (err) {
                    setAnsMsg(`PDF를 읽지 못했습니다: ${(err as Error).message}`);
                  } finally {
                    setAnsBusy(false);
                  }
                }}
              />
            </div>
            <AnswerPointsEditor pointValues={subject?.pointValues} freePoints={custom} questions={questions} answerKey={answerKey} onChange={(q, k) => { setQuestions(q); setAnswerKey(k); }} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="dark-page">
      <header className="page-header">
        <h1>시험지 추가</h1>
      </header>

      {step === 'detecting' ? (
        <div className="progress-box">
          <p>{progress ? progressLabel(progress) : '준비 중…'}</p>
          <div className="progress">
            <div style={{ width: `${progress && progress.total ? (progress.done / progress.total) * 100 : 5}%` }} />
          </div>
        </div>
      ) : (
        <div className="form">
          <div className="field">
            <span>① PDF{srcUrl && <small className="muted"> · 출처 EBSi 원문 링크</small>}</span>
            <button className="big-btn ghost" onClick={() => fileRef.current?.click()} disabled={!!progress || !!download}>
              {download || (progress ? progressLabel(progress) : prep ? `✓ ${prep.file.name} (${prep.pageSizes.length}쪽)` : 'PDF 선택')}
            </button>
            {!srcUrl && !prep && (
              <p className="muted small">
                EBSi 시험지는 내려받지 않고 <Link to="/ebsi">EBSi 기출 찾기</Link>에서 원문 링크로 바로 가져올 수 있습니다. 여기서는 직접 가진
                PDF(문제집 등, 개인 학습용)를 고릅니다.
              </p>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,.pdf"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setLinkUsed('');
                  pick(f);
                }
                e.target.value = '';
              }}
            />
            {prep && !prep.hasText && (
              <p className="muted small">글자 정보가 없는 스캔 PDF입니다. 문항 인식에 OCR을 사용합니다 (처음 한 번 약 16MB 내려받음, 인터넷 필요).</p>
            )}
          </div>

          <div className="field">
            <span>② 과목</span>
            <div className="seg">
              {enabledSubjects.map((s) => (
                <button key={s.id} className={subjectId === s.id ? 'active' : ''} onClick={() => { setSubjectId(s.id as SubjectId); setElective(null); if (!hasFormat(s.id)) setFormat('common'); }}>
                  {s.label} <small>{s.custom ? '시간·문항 수 직접' : `${s.timeLimitMin}분 · ${s.questionCount}문항`}</small>
                </button>
              ))}
            </div>
          </div>

          {custom && (
            <div className="field">
              <span>시험 시간·문항 수 <small className="muted">(학교 시험지에 맞게. 시험지 상세에서 시간은 나중에 바꿀 수 있음)</small></span>
              <div className="area-edit">
                <label className="num-field">
                  시험 시간(분)
                  <input type="number" inputMode="numeric" min={1} max={300} value={customMin} onChange={(e) => setCustomMin(e.target.value)} />
                </label>
                <label className="num-field">
                  문항 수
                  <input type="number" inputMode="numeric" min={1} max={100} value={customCount} onChange={(e) => setCustomCount(e.target.value)} />
                </label>
              </div>
              {!customOk && <p className="error small">시험 시간은 1~300분, 문항 수는 1~100개로 넣어 주세요.</p>}
            </div>
          )}

          <div className="field">
            <span>③ 학년{(!subjectId || hasFormat(subjectId)) && ' · 형식'} <small className="muted">(PDF 첫 페이지로 자동 선택, 바꿀 수 있음)</small></span>
            <div className="seg">
              {LEVELS.map((l) => (
                <button
                  key={l}
                  className={level === l ? 'active' : ''}
                  onClick={() => {
                    setLevel(l);
                    if (l < 3) setFormat('common');
                    setElective(null);
                  }}
                >
                  고{l}
                </button>
              ))}
            </div>
            {(!subjectId || hasFormat(subjectId)) && <div className="seg">
              {(['elective', 'common'] as ExamFormat[]).map((f) => (
                <button key={f} className={format === f ? 'active' : ''} disabled={f === 'elective' && level < 3} onClick={() => { setFormat(f); setElective(null); }}>
                  {FORMAT_LABEL[f]} <small>{f === 'elective' ? '고3·수능 ~2027' : '고1·2, 2028 수능~'}</small>
                </button>
              ))}
            </div>}
          </div>

          <label className="field">
            <span>④ 제목</span>
            <input className="text-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 2025 6월 모평, 2025 3월 고1 학평" />
          </label>

          {needElective && (
            <div className="field">
              <span>⑤ 응시할 선택과목</span>
              <div className="seg">
                {electiveOptions.map((e) => (
                  <button key={e.id} className={elective === e.id ? 'active' : ''} onClick={() => setElective(e.id)}>
                    {e.label}
                  </button>
                ))}
                {!prep?.hasText && (
                  <button className={elective === NO_ELECTIVE ? 'active' : ''} onClick={() => setElective(NO_ELECTIVE)}>
                    없음
                  </button>
                )}
              </div>
            </div>
          )}

          {error && <p className="error">{error}</p>}
          <button className="big-btn" disabled={!canDetect} onClick={detect}>
            자동 문항 인식 시작
          </button>
        </div>
      )}
    </div>
  );
}
