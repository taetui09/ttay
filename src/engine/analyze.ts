// 응시 기록 + 시험지 → 타임라인과 지표. 원본 이벤트는 건드리지 않는다.
import { examSubject } from '../config/subjects';
import type { Exam, ReferenceTimes, Session } from '../db/types';
import { computeMetrics, ENGINE_VERSION, type Metrics } from './metrics';
import { buildTimeline, type Timeline } from './timeline';

export interface Analysis {
  timeline: Timeline;
  metrics: Metrics;
}

/** 리포트·기록 목록에서 쓰는 가벼운 캐시 (Session.analysis) */
export interface AnalysisCache {
  engineVersion: number;
  examSig: string;
  score: number | null;
  maxScore: number;
  totalMs: number;
  /** 문항 번호 → ms (지문 몫 포함) */
  perQuestion: Record<number, number>;
}

export function durationOf(s: Session): number {
  if (s.durationMs != null) return s.durationMs;
  return Math.max(s.aliveT ?? 0, Date.now() - s.startedAt);
}

export function analyze(session: Session, exam: Exam, reference: ReferenceTimes, myAverage?: Record<number, number>): Analysis {
  const subject = examSubject(exam);
  const timeline = buildTimeline({
    events: session.events,
    durationMs: durationOf(session),
    timeLimitMs: session.timeLimitMs,
    questions: exam.questions,
    sets: exam.sets,
  });
  const metrics = computeMetrics(timeline, {
    subject: exam.subject,
    questions: exam.questions,
    sets: exam.sets,
    answerKey: exam.answerKey,
    answers: session.finalAnswers,
    reference,
    areas: exam.areas ?? subject?.areas,
    frontRange: subject?.frontRange,
    timeLimitMs: session.timeLimitMs,
    myAverage,
    refByPointShare: !!subject?.custom,
  });
  return { timeline, metrics };
}

/** 시험지의 영역·배점·정답이 바뀌면 캐시를 다시 만든다. */
export function examSignature(exam: Exam): string {
  const q = exam.questions.map((x) => `${x.no}:${x.points}:${x.rects.map((r) => `${r.x.toFixed(3)},${r.y.toFixed(3)},${r.w.toFixed(3)},${r.h.toFixed(3)}`).join('|')}`).join(';');
  const k = JSON.stringify(exam.answerKey ?? {});
  const s = exam.sets.map((x) => `${x.id}:${x.rects.length}`).join(';');
  let h = 0;
  for (const str of [q, k, s]) for (let i = 0; i < str.length; i++) h = (Math.imul(h, 31) + str.charCodeAt(i)) | 0;
  return `${ENGINE_VERSION}-${h >>> 0}`;
}

export function toCache(a: Analysis, exam: Exam): AnalysisCache {
  const perQuestion: Record<number, number> = {};
  for (const q of a.metrics.questions) perQuestion[q.no] = Math.round(q.ms + q.passageMs);
  return {
    engineVersion: ENGINE_VERSION,
    examSig: examSignature(exam),
    score: a.metrics.summary.score,
    maxScore: a.metrics.summary.maxScore,
    totalMs: a.metrics.summary.totalMs,
    perQuestion,
  };
}

export function validCache(s: Session, exam: Exam): AnalysisCache | null {
  const c = s.analysis;
  return c && c.engineVersion === ENGINE_VERSION && c.examSig === examSignature(exam) ? c : null;
}
