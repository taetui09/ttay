// SPEC 3-4 리포트 지표와 4-4 기준 시간 (순수 함수)
import type { AreaDef, Points, QuestionType } from '../config/subjects';
import type { ReferenceTimes } from '../db/types';
import { isQuestionKey, isSetKey, keyNo, qKey, setKey, type TargetKey } from './assign';
import { PAUSE_MS, visitsOf, type Timeline, type Visit } from './timeline';

/** 분석 규칙이 바뀌면 올린다 (저장된 캐시를 다시 계산하게) */
export const ENGINE_VERSION = 1;

export interface MetricQuestion {
  no: number;
  points: Points;
  type: QuestionType;
  setId?: string;
}

export interface MetricsInput {
  subject: string;
  questions: MetricQuestion[];
  sets: { id: string; from: number; to: number }[];
  answerKey?: Record<number, number>;
  answers: Record<number, number | null>;
  reference: ReferenceTimes;
  areas?: AreaDef[];
  frontRange?: { from: number; to: number };
  timeLimitMs: number;
  /** 같은 번호의 내 평균(ms). 기록이 3회 이상일 때만 */
  myAverage?: Record<number, number>;
  /** 학교 기출 등: 문항 기준 시간 = 제한시간 × 배점 비율 */
  refByPointShare?: boolean;
}

export interface QuestionStat {
  no: number;
  points: Points;
  type: QuestionType;
  setId?: string;
  /** 이 문항에 직접 귀속된 시간 */
  ms: number;
  /** 지문 읽기 시간 ÷ 세트 문항 수 (국어) */
  passageMs: number;
  visits: number;
  revisits: number;
  /** 처음 이 문항에 온 시각 */
  firstT: number | null;
  answer: number | null;
  /** 정답이 없으면 null */
  correct: boolean | null;
  refMs: number;
  myAvgMs?: number;
}

export interface SetStat {
  id: string;
  from: number;
  to: number;
  ms: number;
  visits: number;
  refMs: number;
}

export interface Summary {
  totalMs: number;
  /** 정답이 하나라도 있을 때 */
  score: number | null;
  maxScore: number;
  correct: number;
  graded: number;
  /** 가장 큰 번호의 문항에 처음 도달한 시각 */
  lastQuestionReachT: number | null;
  markingMs: number;
  reviewMs: number;
  unclassifiedMs: number;
  overtimeMs: number;
}

export type WarningKind = 'slow' | 'pause' | 'revisit' | 'returnCorrect' | 'returnWrong' | 'costly' | 'front' | 'area';

export interface Warning {
  kind: WarningKind;
  message: string;
  no?: number;
  t?: number;
}

export interface Metrics {
  summary: Summary;
  questions: QuestionStat[];
  sets: SetStat[];
  visits: Visit[];
  pauses: { t0: number; t1: number; target: TargetKey }[];
  areas: { label: string; from: number; to: number; ms: number }[];
  /** 앞쪽 문항 시간 비율 (0~1). 해당 과목만 */
  frontShare: number | null;
  warnings: Warning[];
}

export function refMinutes(ref: ReferenceTimes, subject: string, points: Points): number {
  return ref.perPoints[subject]?.[points] ?? points * 0.6;
}

export const fmtMin = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}분 ${String(s % 60).padStart(2, '0')}초`;
};

export function computeMetrics(tl: Timeline, input: MetricsInput): Metrics {
  const byTarget = new Map<TargetKey, number>();
  const sums = { marking: 0, review: 0, unclassified: 0, overtime: 0 };
  for (const s of tl.segments) {
    const ms = s.t1 - s.t0;
    byTarget.set(s.target, (byTarget.get(s.target) ?? 0) + ms);
    if (s.target === 'marking') sums.marking += ms;
    else if (s.target === 'review') sums.review += ms;
    else if (s.target === 'unclassified') sums.unclassified += ms;
    if (s.overtime) sums.overtime += ms;
  }
  const visits = visitsOf(tl.segments);
  const visitCount = new Map<TargetKey, number>();
  const firstT = new Map<TargetKey, number>();
  // 문항을 풀다가 OMR에 표기하고 이어서 같은 문항을 풀면 1회 방문으로 본다.
  for (const v of visitsOf(tl.segments.filter((s) => s.target !== 'marking'))) {
    visitCount.set(v.target, (visitCount.get(v.target) ?? 0) + 1);
    if (!firstT.has(v.target)) firstT.set(v.target, v.t0);
  }

  const setSize = new Map<string, number>();
  for (const q of input.questions) if (q.setId) setSize.set(q.setId, (setSize.get(q.setId) ?? 0) + 1);

  const sets: SetStat[] = input.sets.map((s) => ({
    id: s.id,
    from: s.from,
    to: s.to,
    ms: byTarget.get(setKey(s.id)) ?? 0,
    visits: visitCount.get(setKey(s.id)) ?? 0,
    refMs: input.reference.passageReadMin * 60_000,
  }));
  const setMs = new Map(sets.map((s) => [s.id, s.ms]));

  const hasKey = !!input.answerKey && Object.keys(input.answerKey).length > 0;
  const pointSum = input.questions.reduce((a, q) => a + q.points, 0);
  const questions: QuestionStat[] = [...input.questions]
    .sort((a, b) => a.no - b.no)
    .map((q) => {
      const k = qKey(q.no);
      const answer = input.answers[q.no] ?? null;
      const key = input.answerKey?.[q.no];
      const vc = visitCount.get(k) ?? 0;
      return {
        no: q.no,
        points: q.points,
        type: q.type,
        setId: q.setId,
        ms: byTarget.get(k) ?? 0,
        passageMs: q.setId ? (setMs.get(q.setId) ?? 0) / (setSize.get(q.setId) || 1) : 0,
        visits: vc,
        revisits: Math.max(0, vc - 1),
        firstT: firstT.get(k) ?? null,
        answer,
        correct: hasKey && key != null ? answer === key : null,
        refMs: input.refByPointShare ? (input.timeLimitMs * q.points) / (pointSum || 1) : refMinutes(input.reference, input.subject, q.points) * 60_000,
        myAvgMs: input.myAverage?.[q.no],
      };
    });

  const graded = questions.filter((q) => q.correct !== null);
  const maxNo = questions.length ? questions[questions.length - 1].no : null;
  const summary: Summary = {
    totalMs: tl.total,
    score: hasKey ? graded.reduce((a, q) => a + (q.correct ? q.points : 0), 0) : null,
    maxScore: questions.reduce((a, q) => a + q.points, 0),
    correct: graded.filter((q) => q.correct).length,
    graded: graded.length,
    lastQuestionReachT: maxNo == null ? null : (firstT.get(qKey(maxNo)) ?? null),
    markingMs: sums.marking,
    reviewMs: sums.review,
    unclassifiedMs: sums.unclassified,
    overtimeMs: sums.overtime,
  };

  const pauses: Metrics['pauses'] = tl.pauses;

  // 영역별 시간 (지문 세트는 첫 문항이 속한 영역으로)
  const areas = (input.areas ?? []).map((a) => {
    let ms = 0;
    for (const q of questions) if (q.no >= a.from && q.no <= a.to) ms += q.ms;
    for (const s of sets) if (s.from >= a.from && s.from <= a.to) ms += s.ms;
    return { ...a, ms };
  });

  let frontShare: number | null = null;
  if (input.frontRange) {
    const all = questions.reduce((a, q) => a + q.ms, 0);
    const front = questions.filter((q) => q.no >= input.frontRange!.from && q.no <= input.frontRange!.to).reduce((a, q) => a + q.ms, 0);
    frontShare = all > 0 ? front / all : null;
  }

  const warnings = buildWarnings(questions, pauses, areas, frontShare, input);
  return { summary, questions, sets, visits, pauses, areas, frontShare, warnings };
}

const total = (q: QuestionStat) => q.ms + q.passageMs;
const targetLabel = (k: TargetKey) => (isQuestionKey(k) ? `${keyNo(k)}번` : isSetKey(k) ? '지문' : k === 'review' ? '검토' : k === 'marking' ? '마킹' : '미분류');

function buildWarnings(
  qs: QuestionStat[],
  pauses: Metrics['pauses'],
  areas: Metrics['areas'],
  frontShare: number | null,
  input: MetricsInput,
): Warning[] {
  const w: Warning[] = [];
  for (const q of qs) {
    if (q.refMs > 0 && total(q) >= q.refMs * 2) {
      w.push({ kind: 'slow', no: q.no, message: `${q.no}번: ${fmtMin(total(q))} — 기준 ${fmtMin(q.refMs)}의 ${(total(q) / q.refMs).toFixed(1)}배` });
    }
  }
  for (const p of pauses) {
    w.push({ kind: 'pause', t: p.t0, message: `${fmtClockShort(p.t0)}부터 ${fmtMin(p.t1 - p.t0)} 동안 펜이 멈춤 (${targetLabel(p.target)})` });
  }
  for (const q of qs) if (q.revisits >= 3) w.push({ kind: 'revisit', no: q.no, message: `${q.no}번: ${q.revisits}번 다시 돌아옴` });
  for (const q of qs) {
    if (q.visits < 2) continue;
    if (q.correct === true) w.push({ kind: 'returnCorrect', no: q.no, message: `${q.no}번: 넘겼다가 돌아와서 맞힘` });
    else if (q.correct === false) w.push({ kind: 'returnWrong', no: q.no, message: `${q.no}번: 넘겼다가 돌아왔지만 틀림` });
  }
  const costly = qs.filter((q) => q.correct === false && total(q) >= q.refMs).sort((a, b) => total(b) - total(a)).slice(0, 3);
  for (const q of costly) w.push({ kind: 'costly', no: q.no, message: `${q.no}번: ${fmtMin(total(q))}을 쓰고 틀림 (${q.points}점)` });
  if (frontShare != null && input.frontRange) {
    w.push({ kind: 'front', message: `앞쪽 ${input.frontRange.from}~${input.frontRange.to}번에 문항 풀이 시간의 ${Math.round(frontShare * 100)}%를 씀` });
  }
  for (const a of areas) w.push({ kind: 'area', message: `${a.label}(${a.from}~${a.to}번): ${fmtMin(a.ms)}` });
  return w;
}

function fmtClockShort(ms: number) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const HALF_LIFE_DAYS = 60;

/** 최근 기록일수록 무겁게(반감기 60일) 평균. 샘플이 minCount 미만이면 null */
export function weightedAverage(samples: { ageDays: number; value: number }[], minCount = 3): number | null {
  if (samples.length < minCount) return null;
  let sw = 0;
  let sv = 0;
  for (const s of samples) {
    const w = Math.pow(0.5, Math.max(0, s.ageDays) / HALF_LIFE_DAYS);
    sw += w;
    sv += w * s.value;
  }
  return sw > 0 ? sv / sw : null;
}

export { PAUSE_MS };
