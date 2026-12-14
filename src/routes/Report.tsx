// 리포트 (SPEC 3-4). 원본 이벤트에서 매번 다시 계산한다.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { db, getReferenceTimes } from '../db/db';
import type { Exam, ReferenceTimes, Session } from '../db/types';
import { levelLabel, subjectFor } from '../config/subjects';
import { analyze, toCache, validCache, type AnalysisCache } from '../engine/analyze';
import { weightedAverage, type QuestionStat } from '../engine/metrics';
import { useExamPdf } from '../register/useExam';
import { C, CompareChart, fmt, fmtKo, Legend, QuestionBars, SetBars, targetLabel, TimelineChart } from '../report/charts';
import { FullReplay, QuestionReplay } from '../report/Replay';
import { showError } from '../ui/errors';
import { estimateGrade } from '../engine/grade';
import { GradeCutEditor } from '../components/GradeCutEditor';
import { MARK_LABEL, marksOf } from '../take/session';

const DAY = 86_400_000;

interface Others {
  /** 같은 과목의 다른 끝난 응시 (중간에 끝낸 기록 제외), 오래된 순 */
  list: { s: Session; cache: AnalysisCache }[];
}

/** 다른 응시들의 요약 캐시를 모은다 (없거나 낡았으면 다시 계산해서 저장) */
async function loadOthers(cur: Session, exam: Exam, ref: ReferenceTimes): Promise<Others> {
  // 같은 과목·같은 학년끼리만 비교한다 (고1·2와 고3은 다른 시험)
  const exams = new Map((await db.exams.where('subject').equals(exam.subject).toArray()).filter((e) => (e.level ?? 3) === (exam.level ?? 3)).map((e) => [e.id, e]));
  const sessions = (await db.sessions.toArray()).filter((s) => s.id !== cur.id && s.endedAt != null && !s.abandoned && exams.has(s.examId));
  const list: Others['list'] = [];
  for (const s of sessions) {
    const ex = exams.get(s.examId)!;
    let cache = validCache(s, ex);
    if (!cache) {
      cache = toCache(analyze(s, ex, ref), ex);
      db.sessions.update(s.id, { analysis: cache }).catch(() => {});
    }
    list.push({ s, cache });
  }
  list.sort((a, b) => a.s.startedAt - b.s.startedAt);
  return { list };
}

export default function Report() {
  const { sessionId } = useParams();
  const [session, setSession] = useState<Session | null | undefined>();
  const [examId, setExamId] = useState<string>();
  const [ref, setRef] = useState<ReferenceTimes>();
  const [others, setOthers] = useState<Others>();
  const { exam, setExam, doc, pageSizes } = useExamPdf(examId);
  const [cutOpen, setCutOpen] = useState(false);

  useEffect(() => {
    if (!sessionId) return;
    (async () => {
      const s = await db.sessions.get(sessionId);
      setSession(s ?? null);
      if (s) setExamId(s.examId);
      setRef(await getReferenceTimes());
    })().catch(showError);
  }, [sessionId]);

  useEffect(() => {
    if (!session || !exam || !ref) return;
    loadOthers(session, exam, ref).then(setOthers, showError);
  }, [session, exam, ref]);

  // 내 평균: 같은 과목 기록이 3회 이상이면 번호별 가중 평균 (반감기 60일)
  const myAverage = useMemo(() => {
    if (!others || others.list.length < 3) return undefined;
    const out: Record<number, number> = {};
    const nos = new Set(others.list.flatMap((o) => Object.keys(o.cache.perQuestion).map(Number)));
    for (const no of nos) {
      const samples = others.list
        .filter((o) => (o.cache.perQuestion[no] ?? 0) > 0) // 손대지 않은 문항(0초)은 평균에서 뺀다
        .map((o) => ({ ageDays: (Date.now() - o.s.startedAt) / DAY, value: o.cache.perQuestion[no] }));
      const avg = weightedAverage(samples);
      if (avg != null) out[no] = avg;
    }
    return out;
  }, [others]);

  const result = useMemo(() => (session && exam && ref ? analyze(session, exam, ref, myAverage) : null), [session, exam, ref, myAverage]);

  // 이 응시의 요약 캐시 저장
  useEffect(() => {
    if (!result || !session || !exam || session.endedAt == null) return;
    if (!validCache(session, exam)) db.sessions.update(session.id, { analysis: toCache(result, exam) }).catch(() => {});
  }, [result, session, exam]);

  const [selected, setSelected] = useState<number | null>(null);
  const [replayNo, setReplayNo] = useState<number | null>(null);
  const [cursor, setCursor] = useState(0);
  const [showFull, setShowFull] = useState(false);
  const onCursor = useCallback((t: number) => setCursor(t), []);

  if (session === null) return <div className="dark-page">기록을 찾을 수 없습니다. <Link to="/" className="bar-btn">홈</Link></div>;
  if (exam === null) return <div className="dark-page">시험지가 삭제된 기록입니다. <Link to="/records" className="bar-btn">기록</Link></div>;
  if (!session || !exam || !result) return <div className="dark-page muted">분석 중…</div>;

  const subject = subjectFor(exam.subject, exam.format)!;
  const { metrics: m, timeline: tl } = result;
  const sum = m.summary;
  const qs = m.questions;
  const grade = sum.score != null ? estimateGrade(sum.score, exam.gradeCuts) : null;
  const sel = qs.find((q) => q.no === selected) ?? null;
  const marks = marksOf(session.events);
  const marked = qs.filter((q) => marks[q.no]);
  const minNo = qs[0]?.no ?? 1;
  const maxNo = qs[qs.length - 1]?.no ?? 1;
  const korean = exam.sets.length > 0;
  const curSeg = tl.segments.find((s) => cursor >= s.t0 && cursor < s.t1) ?? tl.segments[tl.segments.length - 1];

  // 회차 비교
  const prev = others?.list.filter((o) => o.s.startedAt < session.startedAt).pop();
  const groups = compareGroups(subject.compareGroups, exam.areas ?? subject.areas, subject.questionCount);
  const cur = toCache(result, exam);
  const groupRows = groups.map((g) => ({ label: g.label, cur: avgIn(cur.perQuestion, g), prev: prev ? avgIn(prev.cache.perQuestion, g) : null }));
  const date = new Date(session.startedAt).toLocaleString('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  return (
    <div className="dark-page report">
      <header className="page-header">
        <Link to="/" className="bar-btn">‹ 홈</Link>
        <div>
          <h1>{exam.title}</h1>
          <div className="muted small">{levelLabel(exam.level)} {subject.label} · {date}{session.abandoned && ' · 중간에 끝낸 기록'}</div>
        </div>
        <span className="spacer" />
        <Link to="/records" className="bar-btn">기록</Link>
      </header>

      {session.endedAt == null && (
        <p className="warn">아직 끝나지 않은 응시입니다. <Link to={`/take/${exam.id}`} className="bar-btn">이어서 풀기</Link></p>
      )}

      {sum.score == null && session.endedAt != null && (
        <div className="grade-prompt">
          <span>정답을 입력하면 바로 채점하고, 등급컷이 있으면 예상 등급·표준점수도 알려 드립니다.</span>
          <Link className="big-btn" to={`/exams/${exam.id}/answers?back=${encodeURIComponent(`/report/${session.id}`)}`}>정답 입력하고 채점</Link>
        </div>
      )}

      {session.endedAt != null && (exam.source?.answerUrl || exam.source?.commentaryUrl) && (
        <nav className="home-actions">
          {exam.source.answerUrl && <Link className="big-btn ghost" to={`/view?src=${encodeURIComponent(exam.source.answerUrl)}`}>EBSi 정답 원문</Link>}
          {exam.source.commentaryUrl && <Link className="big-btn ghost" to={`/view?src=${encodeURIComponent(exam.source.commentaryUrl)}`}>EBSi 해설 원문</Link>}
        </nav>
      )}

      <section className="cards">
        <Card label="점수" value={sum.score == null ? '–' : `${sum.score}`} sub={sum.score == null ? '정답 미입력' : `/ ${sum.maxScore}점 · ${sum.correct}/${sum.graded} 정답`} />
        {sum.score != null && (grade ? (
          <div className="stat-card grade-card" onClick={() => setCutOpen((v) => !v)}>
            <div className="muted small">예상 등급</div>
            <div className="stat-value">{grade.grade}등급{grade.orLower && <small> 이하</small>}</div>
            <div className="muted small">
              {[grade.std != null && `표준점수 ${grade.std}`, grade.pct != null && `백분위 ${grade.pct}`].filter(Boolean).join(' · ') || (grade.orLower ? '입력한 컷보다 낮음' : '표준점수 미입력')}
              {grade.toNext && <><br />{grade.toNext.grade}등급까지 {grade.toNext.points}점</>}
            </div>
          </div>
        ) : (
          <button className="stat-card grade-card as-button" onClick={() => setCutOpen(true)}>
            <div className="muted small">예상 등급</div>
            <div className="stat-value">–</div>
            <div className="muted small">등급컷을 입력하면 계산</div>
          </button>
        ))}
        <Card label="총 소요 시간" value={fmt(sum.totalMs)} sub={sum.overtimeMs > 0 ? `초과 ${fmtKo(sum.overtimeMs)}` : `제한 ${exam.timeLimitMin}분`} warn={sum.overtimeMs > 0} />
        <Card label="마지막 문항 도달" value={sum.lastQuestionReachT == null ? '–' : fmt(sum.lastQuestionReachT)} sub={`${maxNo}번에 처음 온 시각`} />
        <Card label="마킹" value={fmt(sum.markingMs)} sub="OMR 표기" />
        <Card label="검토" value={fmt(sum.reviewMs)} sub="마지막 획 이후" />
        {sum.unclassifiedMs > 0 && <Card label="미분류" value={fmt(sum.unclassifiedMs)} sub="앱이 꺼져 있던 시간 등" />}
      </section>

      {cutOpen && (
        <section className="panel">
          <div className="panel-head">
            <h2>등급컷 ({exam.title})</h2>
            <button className="bar-btn" onClick={() => setCutOpen(false)}>닫기</button>
          </div>
          <GradeCutEditor
            value={exam.gradeCuts}
            hint="예상 등급은 이 시험의 실제 등급컷을 기준으로 합니다. 컷 사이 점수의 표준점수·백분위는 직선으로 이어서 추정합니다."
            onSave={async (cuts) => {
              await db.exams.update(exam.id, { gradeCuts: cuts });
              setExam({ ...exam, gradeCuts: cuts });
            }}
          />
        </section>
      )}

      <section className="panel">
        <h2>문항별 시간</h2>
        <Legend
          items={[
            { color: C.correct, label: 'O 맞음' },
            { color: C.wrong, label: 'X 틀림' },
            { color: C.ungraded, label: '미채점' },
            ...(korean ? [{ color: C.ungraded, label: '지문 읽기 몫', faded: true }] : []),
            { color: C.ref, label: '기준 시간', dashed: true },
            ...(myAverage ? [{ color: '#ffd400', label: '내 평균', diamond: true }] : []),
          ]}
        />
        <QuestionBars qs={qs} selected={selected} onSelect={(no) => setSelected(no === selected ? null : no)} />
        {marked.length > 0 && (
          <div className="mark-list">
            <span className="muted small">응시 중 표시한 문항</span>
            {marked.map((q) => (
              <button key={q.no} className={`chip-mark ${marks[q.no]} ${selected === q.no ? 'active' : ''}`} onClick={() => setSelected(q.no)}>
                {q.no}번 {marks[q.no] === 'review' ? '★' : '?'} {MARK_LABEL[marks[q.no]]} · {fmt(q.ms)}
                {q.correct != null && (q.correct ? ' · O' : ' · X')}
              </button>
            ))}
          </div>
        )}
        {sel ? (
          <QuestionDetail q={sel} onReplay={() => setReplayNo(sel.no)} canReplay={!!doc} />
        ) : (
          <p className="muted small">막대를 누르면 자세히 보고 필기를 재생할 수 있습니다.</p>
        )}
        <details className="table-view">
          <summary>표로 보기</summary>
          <table>
            <thead>
              <tr><th>번호</th><th>배점</th><th>시간</th>{korean && <th>지문 몫</th>}<th>기준</th>{myAverage && <th>내 평균</th>}<th>방문</th><th>답</th><th>정답</th><th>표시</th></tr>
            </thead>
            <tbody>
              {qs.map((q) => (
                <tr key={q.no} onClick={() => setSelected(q.no)}>
                  <td>{q.no}</td><td>{q.points}</td><td>{fmt(q.ms)}</td>{korean && <td>{q.passageMs ? fmt(q.passageMs) : ''}</td>}<td>{fmt(q.refMs)}</td>
                  {myAverage && <td>{q.myAvgMs != null ? fmt(q.myAvgMs) : ''}</td>}
                  <td>{q.visits}</td><td>{q.answer ?? '–'}</td><td>{q.correct == null ? '' : q.correct ? 'O' : 'X'}</td><td>{marks[q.no] ? MARK_LABEL[marks[q.no]] : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>

      {korean && (
        <section className="panel">
          <h2>지문 세트별 시간</h2>
          <Legend items={[{ color: C.set, label: '지문 읽기' }, { color: C.question, label: '소속 문항 풀이' }, { color: C.ref, label: '기준 시간', dashed: true }]} />
          <SetBars sets={m.sets} qs={qs} passageRefMs={ref!.passageReadMin * 60_000} perQuestionRef={(q) => q.refMs} />
        </section>
      )}

      <section className="panel">
        <h2>풀이 타임라인</h2>
        <Legend
          items={[
            { color: C.question, label: '문항' },
            ...(korean ? [{ color: C.set, label: '지문' }] : []),
            { color: C.marking, label: '마킹' },
            { color: C.review, label: '검토' },
            { color: C.unclassified, label: '미분류(앱 꺼짐)', hatch: true },
            ...(sum.overtimeMs > 0 ? [{ color: C.wrong, label: '제한시간 초과(빗금)', hatch: true }] : []),
          ]}
        />
        <TimelineChart
          visits={m.visits}
          segments={tl.segments}
          sets={m.sets}
          minNo={minNo}
          maxNo={maxNo}
          totalMs={tl.total}
          limitMs={session.timeLimitMs}
          cursor={showFull ? cursor : null}
          onPick={(t) => {
            setCursor(t);
            setShowFull(true);
          }}
        />
        <p className="muted small">
          {curSeg && showFull ? `${fmt(cursor)} · ${targetLabel(curSeg.target, m.sets)}` : '타임라인을 누르면 그 시점의 시험지 필기를 아래에서 볼 수 있습니다.'}
        </p>
      </section>

      <section className="panel">
        <h2>점검 지표</h2>
        {m.warnings.length === 0 ? (
          <p className="muted">특별히 걸리는 항목이 없습니다.</p>
        ) : (
          <ul className="warnings">
            {m.warnings.map((w, i) => (
              <li key={i} className={`w-${w.kind}`} onClick={() => w.no != null && setSelected(w.no)}>
                <span className="w-icon" aria-hidden>{icon(w.kind)}</span>
                <span className="w-kind">{kindLabel(w.kind)}</span>
                {w.message}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>시험 전체 리플레이</h2>
          <button className="bar-btn" onClick={() => setShowFull((v) => !v)}>{showFull ? '접기' : '열기'}</button>
        </div>
        {showFull && doc && (
          <FullReplay
            doc={doc}
            pageSizes={pageSizes}
            pages={exam.pages}
            events={session.events}
            totalMs={tl.total}
            t={cursor}
            onT={onCursor}
            label={curSeg ? targetLabel(curSeg.target, m.sets) : '–'}
          />
        )}
      </section>

      {groupRows.length > 0 && (
        <section className="panel">
          <h2>회차 비교</h2>
          {prev ? (
            <>
              <p className="muted small">
                구간별 문항당 평균 시간 · 지난 회차: {new Date(prev.s.startedAt).toLocaleDateString('ko-KR')} (같은 학년·과목 기록 {others!.list.length + 1}회)
              </p>
              <Legend items={[{ color: C.ungraded, label: '지난 회차' }, { color: C.question, label: '이번 회차' }]} />
              <CompareChart groups={groupRows} />
            </>
          ) : (
            <p className="muted">같은 학년·과목 기록이 2회 이상이면 지난 회차와 비교합니다.</p>
          )}
        </section>
      )}

      {replayNo != null && doc && (
        <QuestionReplay
          doc={doc}
          pageSizes={pageSizes}
          question={exam.questions.find((q) => q.no === replayNo)!}
          events={session.events}
          strokes={tl.strokes}
          onClose={() => setReplayNo(null)}
        />
      )}
    </div>
  );
}

function Card({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className="stat-card">
      <div className="muted small">{label}</div>
      <div className={`stat-value ${warn ? 'warn' : ''}`}>{value}</div>
      {sub && <div className="muted small">{sub}</div>}
    </div>
  );
}

function QuestionDetail({ q, onReplay, canReplay }: { q: QuestionStat; onReplay: () => void; canReplay: boolean }) {
  return (
    <div className="q-detail">
      <strong>{q.no}번</strong>
      <span>{q.points}점</span>
      <span>{fmtKo(q.ms)}{q.passageMs > 0 && ` + 지문 몫 ${fmtKo(q.passageMs)}`}</span>
      <span className="muted">기준 {fmtKo(q.refMs)}{q.myAvgMs != null && ` · 내 평균 ${fmtKo(q.myAvgMs)}`}</span>
      <span>방문 {q.visits}회</span>
      <span>
        답 {q.answer ?? '–'}
        {q.correct != null && (q.correct ? <b className="ok"> ✓ 맞음</b> : <b className="error"> ✗ 틀림</b>)}
      </span>
      <button className="big-btn" onClick={onReplay} disabled={!canReplay}>▶ 필기 재생</button>
    </div>
  );
}

const kindLabel = (k: string) =>
  ({ slow: '시간 초과', pause: '긴 정지', revisit: '재방문', returnCorrect: '돌아와 맞힘', returnWrong: '돌아와 틀림', costly: '손해', front: '앞쪽 비율', area: '영역 시간' })[k] ?? k;
const icon = (k: string) =>
  ({ slow: '⏱', pause: '⏸', revisit: '↺', returnCorrect: '✓', returnWrong: '✗', costly: '!', front: '◧', area: '▤' })[k] ?? '•';

interface Group {
  label: string;
  from: number;
  to: number;
}
function compareGroups(spec: 'areas' | number, areas: { label: string; from: number; to: number }[] | undefined, n: number): Group[] {
  if (spec === 'areas') return (areas ?? []).map((a) => ({ label: `${a.label} ${a.from}~${a.to}`, from: a.from, to: a.to }));
  const out: Group[] = [];
  for (let a = 1; a <= n; a += spec) out.push({ label: `${a}~${Math.min(n, a + spec - 1)}번`, from: a, to: Math.min(n, a + spec - 1) });
  return out;
}
function avgIn(per: Record<number, number>, g: Group): number {
  const v = Object.entries(per)
    .filter(([no]) => Number(no) >= g.from && Number(no) <= g.to)
    .map(([, ms]) => ms);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
}
