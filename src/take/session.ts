// 응시 기록(Session)을 만들고, 이벤트를 모으고, IndexedDB에 저장한다 (SPEC 3-3 "기록하는 이벤트", "자동 저장").
import { db, newId } from '../db/db';
import type { Exam, OmrEvent, QuestionMark, Session, SessionEvent, VisibilityEvent } from '../db/types';
import type { InkEvent } from '../ink/types';

export function isInkEvent(e: SessionEvent): e is InkEvent {
  return e.type === 'stroke' || e.type === 'erase' || e.type === 'undo';
}

/** 이벤트의 시각. 획은 마지막 점의 시각 */
export function eventTime(e: SessionEvent): number {
  if (e.type === 'stroke') return e.points.length ? e.points[e.points.length - 1][3] : 0;
  return e.t;
}

export function lastEventTime(events: SessionEvent[]): number {
  let t = 0;
  for (const e of events) t = Math.max(t, eventTime(e));
  return t;
}

export function newSession(exam: Exam, startedAt = Date.now()): Session {
  return {
    id: newId(),
    examId: exam.id,
    startedAt,
    timeLimitMs: exam.timeLimitMin * 60_000,
    overtimeMs: 0,
    events: [],
    finalAnswers: {},
  };
}

/** 끝나지 않은 가장 최근 응시 */
export async function findUnfinished(examId: string): Promise<Session | undefined> {
  const list = await db.sessions.where('examId').equals(examId).toArray();
  return list.filter((s) => s.endedAt == null).sort((a, b) => b.startedAt - a.startedAt)[0];
}

/** 응시를 끝낸 것으로 표시할 값 */
export function endFields(s: Session, durationMs: number, endedAt = Date.now()): Partial<Session> {
  const d = Math.max(0, Math.round(durationMs));
  return { endedAt, durationMs: d, overtimeMs: Math.max(0, d - s.timeLimitMs) };
}

/** 새로 시작할 때 이전 미완료 응시를 마지막 저장 시점에서 끝낸다 (docs/DECISIONS.md) */
export async function abandonSession(s: Session) {
  const d = Math.max(s.aliveT ?? 0, lastEventTime(s.events));
  // [계속 풀기]를 고르지 않았다면 제한시간을 넘지 않게 자른다.
  const dur = s.continuedAt == null ? Math.min(d, s.timeLimitMs) : d;
  await db.sessions.update(s.id, { ...endFields(s, dur), abandoned: true });
}

/**
 * 응시 중 기록기. 이벤트를 원본 그대로 쌓고, 5초마다 그리고 visibilitychange 때 저장한다.
 * 저장은 순서대로 한 번에 하나씩 한다.
 */
export class SessionRecorder {
  private dirty = false;
  private chain: Promise<unknown> = Promise.resolve();
  constructor(
    readonly session: Session,
    private now: () => number,
  ) {}

  push(ev: SessionEvent) {
    this.session.events.push(ev);
    this.dirty = true;
  }

  omr(no: number, value: number | null) {
    const ev: OmrEvent = { type: 'omr', t: this.now(), no, value };
    this.push(ev);
    this.session.finalAnswers = { ...this.session.finalAnswers, [no]: value };
  }

  mark(no: number, mark: QuestionMark | null) {
    this.push({ type: 'mark', t: this.now(), no, mark });
  }

  visibility(state: VisibilityEvent['state'], t = this.now()) {
    this.push({ type: 'visibility', t, state });
  }

  markDirty() {
    this.dirty = true;
  }

  /** 바뀐 게 있으면 저장. force면 무조건 */
  save(force = false): Promise<unknown> {
    if (!this.dirty && !force) return this.chain;
    this.dirty = false;
    this.session.aliveT = this.now();
    const snapshot = { ...this.session };
    this.chain = this.chain.then(() => db.sessions.put(snapshot)).catch((e) => {
      this.dirty = true;
      throw e;
    });
    return this.chain;
  }
}

/** 이벤트 로그에서 문항 표시의 마지막 상태 */
export function marksOf(events: SessionEvent[]): Record<number, QuestionMark> {
  const out: Record<number, QuestionMark> = {};
  for (const e of events) {
    if (e.type !== 'mark') continue;
    if (e.mark) out[e.no] = e.mark;
    else delete out[e.no];
  }
  return out;
}

export const MARK_LABEL: Record<QuestionMark, string> = { review: '다시 보기', unsure: '헷갈림' };
export const nextMark = (m: QuestionMark | undefined): QuestionMark | null => (m == null ? 'review' : m === 'review' ? 'unsure' : null);
