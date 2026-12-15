// 응시 화면 (SPEC 3-3). 시작 전 → 3초 카운트다운 → 응시 → 종료 시 리포트로.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useExamPdf } from '../register/useExam';
import { PdfInkViewer, type ToolChoice, type ZoomLevel } from '../pdf/PdfInkViewer';
import type { PageSize, PDFDocumentProxy } from '../pdf/pdf';
import { defaultTool, InkToolbar } from '../components/InkToolbar';
import { InkController } from '../ink/InkController';
import { getSubject } from '../config/subjects';
import type { Exam, QuestionMark, Session, ViewportEvent } from '../db/types';
import { abandonSession, endFields, findUnfinished, isInkEvent, lastEventTime, marksOf, newSession, SessionRecorder } from '../take/session';
import { OmrPanel } from '../take/OmrPanel';
import { HoldButton } from '../ui/HoldButton';
import { db } from '../db/db';
import { showError } from '../ui/errors';
import { useWakeLock } from '../take/wakeLock';

export function fmtClock(ms: number): string {
  const s = Math.floor(Math.abs(ms) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

type Phase = { kind: 'pre' } | { kind: 'countdown'; n: number } | { kind: 'run'; session: Session; resumed: boolean };

export default function Take() {
  const { examId } = useParams();
  const { exam, doc, pageSizes, error } = useExamPdf(examId);
  const [pending, setPending] = useState<Session | null | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>({ kind: 'pre' });
  const wake = useWakeLock();

  useEffect(() => {
    if (!examId) return;
    findUnfinished(examId).then((s) => setPending(s ?? null), showError);
  }, [examId]);

  // 카운트다운
  useEffect(() => {
    if (phase.kind !== 'countdown' || !exam) return;
    if (phase.n === 0) {
      const s = newSession(exam);
      db.sessions.put(s).catch(showError);
      setPhase({ kind: 'run', session: s, resumed: false });
      return;
    }
    const id = window.setTimeout(() => setPhase({ kind: 'countdown', n: phase.n - 1 }), 1000);
    return () => clearTimeout(id);
  }, [phase, exam]);

  if (exam === null) {
    return (
      <div className="dark-page">
        <p>시험지를 찾을 수 없습니다.</p>
        <Link to="/" className="bar-btn">‹ 홈</Link>
      </div>
    );
  }

  if (phase.kind === 'run' && exam && doc) {
    return <ExamRunner exam={exam} doc={doc} pageSizes={pageSizes} session={phase.session} resumed={phase.resumed} />;
  }

  const subject = exam ? getSubject(exam.subject) : undefined;
  const elective = subject?.electives.find((e) => e.id === exam?.elective)?.label;
  const ready = !!(exam && doc && pending !== undefined);

  const startNew = async () => {
    wake.request();
    if (pending) await abandonSession(pending).catch(showError);
    setPending(null);
    setPhase({ kind: 'countdown', n: 3 });
  };
  const resume = () => {
    if (!pending) return;
    wake.request();
    setPhase({ kind: 'run', session: pending, resumed: true });
  };

  return (
    <div className="dark-page pre-start">
      <header className="page-header">
        <Link to={exam ? `/exams/${exam.id}` : '/'} className="bar-btn">‹ 나가기</Link>
      </header>
      {error && <p className="error">{error}</p>}
      {phase.kind === 'countdown' ? (
        <div className="countdown" aria-live="assertive">{phase.n || '시작'}</div>
      ) : (
        <div className="pre-card">
          <span className="chip">{subject?.label ?? '…'}{elective && ` · ${elective}`}</span>
          <h1>{exam?.title ?? '불러오는 중…'}</h1>
          <dl className="pre-facts">
            <div><dt>제한시간</dt><dd>{exam?.timeLimitMin ?? '–'}분</dd></div>
            <div><dt>문항 수</dt><dd>{exam?.questions.length ?? '–'}</dd></div>
          </dl>
          {pending ? (
            <>
              <p className="warn">
                끝내지 않은 응시가 있습니다 ({new Date(pending.startedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })} 시작,
                {' '}남은 시간 {fmtClock(Math.max(0, pending.timeLimitMs - (Date.now() - pending.startedAt)))}).
                <br />
                <span className="muted small">앱을 닫은 동안에도 시간은 흘렀고, 그 시간은 리포트에 '미분류'로 표시됩니다.</span>
              </p>
              <div className="pre-actions">
                <button className="big-btn start-btn" disabled={!ready} onClick={resume}>이어서 풀기</button>
                <button className="big-btn ghost" disabled={!ready} onClick={startNew}>새로 시작</button>
              </div>
              <p className="muted small">새로 시작하면 이전 응시는 마지막 저장 시점에서 끝난 기록으로 남습니다.</p>
            </>
          ) : (
            <div className="pre-actions">
              <button className="big-btn start-btn" disabled={!ready} onClick={startNew}>{ready ? '시작' : '준비 중…'}</button>
            </div>
          )}
          {exam?.subject === 'english' && (
            <p className="small">듣기(1~17번) 음원은 앱에서 나오지 않습니다. [시작]과 함께 휴대폰 등 다른 기기에서 듣기 음원을 틀어 주세요.</p>
          )}
          <p className="muted small">Apple Pencil로만 필기됩니다. 손가락은 스크롤용입니다. [종료]는 1초 길게 누르세요.</p>
        </div>
      )}
    </div>
  );
}

function ExamRunner({ exam, doc, pageSizes, session, resumed }: { exam: Exam; doc: PDFDocumentProxy; pageSizes: PageSize[]; session: Session; resumed: boolean }) {
  const nav = useNavigate();
  const [ink] = useState(() => {
    // t=0은 시작 벽시계 시각. 이어서 풀 때도 같은 기준이라서 앱을 닫은 동안의 시간도 흐른다.
    const c = new InkController(performance.now() - (Date.now() - session.startedAt));
    c.load(session.events.filter(isInkEvent));
    return c;
  });
  const now = useCallback(() => ink.rel(), [ink]);
  const [rec] = useState(() => new SessionRecorder(session, () => ink.rel()));
  const [answers, setAnswers] = useState<Record<number, number | null>>(() => ({ ...session.finalAnswers }));
  const [tool, setTool] = useState<ToolChoice>(defaultTool);
  const [zoom, setZoom] = useState<ZoomLevel>(1);
  const [canUndo, setCanUndo] = useState(ink.canUndo);
  const [t, setT] = useState(() => now());
  const [clockHidden, setClockHidden] = useState(false);
  const [omrOpen, setOmrOpen] = useState(() => localStorage.getItem('omrOpen') !== '0');
  const [timeUp, setTimeUp] = useState(false);
  const continued = useRef(session.continuedAt != null);
  const ended = useRef(false);
  useWakeLock(true);

  // 필기 이벤트를 응시 기록에 그대로 쌓는다.
  useEffect(() => {
    ink.onEvent = (ev) => rec.push(ev);
    const unsub = ink.subscribe(() => setCanUndo(ink.canUndo));
    return () => {
      ink.onEvent = undefined;
      unsub();
    };
  }, [ink, rec]);

  // 이어서 풀기: 앱이 꺼져 있던 구간을 백그라운드로 기록한다.
  useEffect(() => {
    if (!resumed) return;
    const ev = session.events;
    const lastVis = [...ev].reverse().find((e) => e.type === 'visibility');
    if (!lastVis || lastVis.type !== 'visibility' || lastVis.state !== 'hidden') {
      rec.visibility('hidden', Math.max(session.aliveT ?? 0, lastEventTime(ev)));
    }
    rec.visibility('visible');
    rec.save(true).catch(showError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 자동 저장 5초 + 앱 전환
  useEffect(() => {
    const id = window.setInterval(() => rec.save().catch(showError), 5000);
    const onVis = () => {
      if (ended.current) return;
      rec.visibility(document.visibilityState === 'hidden' ? 'hidden' : 'visible');
      rec.save(true).catch(showError);
    };
    const onHide = () => {
      if (!ended.current) rec.save(true).catch(showError);
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onHide);
      if (!ended.current) rec.save(true).catch(showError);
    };
  }, [rec]);

  // 타이머
  useEffect(() => {
    const id = window.setInterval(() => setT(now()), 250);
    return () => clearInterval(id);
  }, [now]);
  const limit = session.timeLimitMs;
  const remaining = limit - t;
  useEffect(() => {
    if (remaining <= 0 && !continued.current && !ended.current) setTimeUp(true);
  }, [remaining]);

  const lastViewport = useRef<ViewportEvent | null>(null);
  const onViewport = useCallback(
    (v: { page: number; y0: number; y1: number }) => {
      const l = lastViewport.current;
      if (l && l.page === v.page && l.y0 === v.y0 && l.y1 === v.y1) return;
      const ev: ViewportEvent = { type: 'viewport', t: ink.rel(), ...v };
      lastViewport.current = ev;
      rec.push(ev);
    },
    [ink, rec],
  );

  const [marks, setMarks] = useState<Record<number, QuestionMark>>(() => marksOf(session.events));
  const onMark = (no: number, mark: QuestionMark | null) => {
    rec.mark(no, mark);
    setMarks((m) => {
      const n = { ...m };
      if (mark) n[no] = mark;
      else delete n[no];
      return n;
    });
  };
  const [jump, setJump] = useState<{ page: number; y: number; align: 'top'; key: number } | null>(null);
  const onJump = (no: number) => {
    const q = questions.find((x) => x.no === no);
    const r = q?.rects[0];
    if (q && r) setJump({ page: q.page, y: r.y, align: 'top', key: Date.now() });
  };

  const onAnswer = (no: number, value: number | null) => {
    rec.omr(no, value);
    setAnswers((a) => ({ ...a, [no]: value }));
  };

  const finish = async (durationMs: number) => {
    if (ended.current) return;
    ended.current = true;
    Object.assign(session, endFields(session, durationMs));
    try {
      await rec.save(true);
      nav(`/report/${session.id}`, { replace: true });
    } catch (e) {
      ended.current = false;
      showError(e);
    }
  };

  const leave = async () => {
    if (!confirm('응시를 멈추고 나갈까요?\n시간은 계속 흐르고, 다시 들어오면 이어서 풀 수 있습니다.')) return;
    await rec.save(true).catch(showError);
    nav(`/exams/${exam.id}`);
  };

  const toggleOmr = (open: boolean) => {
    setOmrOpen(open);
    localStorage.setItem('omrOpen', open ? '1' : '0');
  };

  const questions = useMemo(() => [...exam.questions].sort((a, b) => a.no - b.no), [exam.questions]);
  const over = remaining < 0;
  const clockClass = over || remaining <= 5 * 60_000 ? 'danger' : remaining <= 10 * 60_000 ? 'warn' : '';

  return (
    <div className="take-screen">
      <header className="take-bar">
        <button className="bar-btn" onClick={leave} aria-label="나가기">‹</button>
        <div className="take-title">{getSubject(exam.subject)?.label} · {exam.title}</div>
        <button className={`clock ${clockClass} ${clockHidden ? 'hidden-clock' : ''}`} onClick={() => setClockHidden((v) => !v)} aria-label="남은 시간 (탭하면 숨기기)">
          {clockHidden ? '시간 보기' : over ? `+${fmtClock(-remaining)}` : fmtClock(remaining)}
        </button>
        {!omrOpen && (
          <button className="bar-btn" onClick={() => toggleOmr(true)}>답안</button>
        )}
        <HoldButton className="end-btn" onHold={() => finish(now())}>종료</HoldButton>
      </header>
      <div className="take-body">
        <PdfInkViewer doc={doc} pageSizes={pageSizes} pages={exam.pages} ink={ink} tool={tool} zoom={zoom} onZoom={setZoom} onViewport={onViewport} focus={jump}>
          <InkToolbar tool={tool} onTool={setTool} zoom={zoom} onZoom={setZoom} canUndo={canUndo} onUndo={() => ink.undo()} />
        </PdfInkViewer>
        {omrOpen && <OmrPanel questions={questions} answers={answers} onAnswer={onAnswer} onClose={() => toggleOmr(false)} marks={marks} onMark={onMark} onJump={onJump} />}
      </div>
      {timeUp && (
        <div className="modal-backdrop">
          <div className="modal" role="alertdialog" aria-label="시간 종료">
            <h2>시간이 끝났습니다</h2>
            <p>제한시간 {exam.timeLimitMin}분이 지났습니다.</p>
            <div className="modal-actions">
              <button className="big-btn" onClick={() => finish(limit)}>그대로 종료</button>
              <button
                className="big-btn ghost"
                onClick={() => {
                  continued.current = true;
                  session.continuedAt = now();
                  rec.markDirty();
                  rec.save().catch(showError);
                  setTimeUp(false);
                }}
              >
                계속 풀기 <small>(초과 시간 별도 기록)</small>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
