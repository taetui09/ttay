// SPEC 4-3: 시간 귀속 (순수 함수). 시험 전체 [0, T]를 빈틈없이 구간으로 나눈다. 구간 합 = T.
import type { SessionEvent, ViewportEvent } from '../db/types';
import type { StrokeEvent } from '../ink/types';
import { assignStroke, indexRegions, type Regions, type TargetKey } from './assign';

export type SegmentSource = 'stroke' | 'gap' | 'marking' | 'review' | 'background';

export interface Segment {
  t0: number;
  t1: number;
  target: TargetKey;
  source: SegmentSource;
  /** 120초 이상 이어진 빈 구간에서 나온 구간 */
  pause?: boolean;
  /** 제한시간 이후 */
  overtime?: boolean;
}

export interface StrokeInfo {
  id: string;
  page: number;
  t0: number;
  t1: number;
  target: TargetKey;
}

export interface Timeline {
  total: number;
  segments: Segment[];
  strokes: StrokeInfo[];
  /** 앱이 백그라운드에 있던 구간 */
  background: [number, number][];
  /** 긴 정지(120초 이상 빈 구간) 하나하나. target은 그 구간이 귀속된 (다음 획의) 대상 */
  pauses: { t0: number; t1: number; target: TargetKey }[];
}

export interface TimelineInput extends Regions {
  events: SessionEvent[];
  /** 총 응시 시간 T (ms) */
  durationMs: number;
  timeLimitMs: number;
}

/** 빈 구간이 이 길이 이상이면 pause 플래그 */
export const PAUSE_MS = 120_000;
/** 마지막 OMR 입력 뒤 마킹으로 보는 시간 */
export const MARK_TAIL_MS = 5_000;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function buildTimeline(input: TimelineInput): Timeline {
  const T = Math.max(0, input.durationMs);
  const index = indexRegions(input);

  // ---- 획: 시작 시각 순, 겹치지 않게 자른다 ----
  const raw = input.events.filter((e): e is StrokeEvent => e.type === 'stroke' && e.points.length > 0);
  raw.sort((a, b) => a.points[0][3] - b.points[0][3]);
  const strokes: StrokeInfo[] = [];
  const pending: (TargetKey | null)[] = [];
  let prev: TargetKey | null = null;
  let cursor = 0;
  for (const s of raw) {
    const t0 = clamp(Math.max(s.points[0][3], cursor), 0, T);
    const t1 = clamp(s.points[s.points.length - 1][3], t0, T);
    cursor = t1;
    const target = assignStroke(s, index, prev);
    if (target) prev = target;
    pending.push(target);
    strokes.push({ id: s.id, page: s.page, t0, t1, target: target ?? 'unclassified' });
  }
  // 처음 몇 획이 어디에도 속하지 않으면(직전 획도 없음) 다음 획의 문항을 따른다.
  let next: TargetKey | null = null;
  for (let i = strokes.length - 1; i >= 0; i--) {
    if (pending[i]) next = pending[i];
    else if (next) strokes[i].target = next;
  }

  const omrTimes = input.events
    .filter((e) => e.type === 'omr')
    .map((e) => (e as { t: number }).t)
    .filter((t) => t >= 0 && t <= T)
    .sort((a, b) => a - b);
  const viewports = input.events.filter((e): e is ViewportEvent => e.type === 'viewport').sort((a, b) => a.t - b.t);
  const background = backgroundIntervals(input.events, T);

  const segs: Segment[] = [];
  const push = (t0: number, t1: number, target: TargetKey, source: SegmentSource, pause = false) => {
    if (t1 <= t0) return;
    segs.push(pause ? { t0, t1, target, source, pause } : { t0, t1, target, source });
  };
  const bgOverlap = (a: number, b: number) => background.reduce((sum, [x, y]) => sum + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0);
  const marksIn = (a: number, b: number) => omrTimes.filter((t) => t > a && t < b);

  /** 두 획 사이: 기본은 다음 획의 문항. 보이는 페이지가 바뀌면 그 시점에서 나눈다. OMR 입력은 마킹으로 분리. */
  const pauses: Timeline['pauses'] = [];
  const fillGap = (a: number, b: number, before: StrokeInfo | null, after: StrokeInfo | null) => {
    if (b <= a) return;
    const pause = b - a - bgOverlap(a, b) >= PAUSE_MS;
    if (pause) pauses.push({ t0: a, t1: b, target: after?.target ?? 'unclassified' });
    const marks = marksIn(a, b);
    const target = (x: StrokeInfo | null) => x?.target ?? 'unclassified';
    const split = (x: number, y: number) => {
      if (y <= x) return;
      if (before && after) {
        const change = viewports.find((v) => v.t > x && v.t < y && v.page !== before.page);
        if (change) {
          push(x, change.t, before.target, 'gap', pause);
          push(change.t, y, after.target, 'gap', pause);
          return;
        }
      }
      push(x, y, target(after), 'gap', pause);
    };
    if (marks.length) {
      const m0 = marks[0];
      const m1 = Math.min(marks[marks.length - 1] + MARK_TAIL_MS, b);
      split(a, m0);
      push(m0, m1, 'marking', 'marking');
      push(m1, b, target(after), 'gap', pause);
    } else split(a, b);
  };

  /** 마지막 획 이후 ~ 종료: 마킹 또는 검토 (획이 하나도 없으면 미분류) */
  const fillTail = (a: number, b: number) => {
    if (b <= a) return;
    const rest: TargetKey = strokes.length ? 'review' : 'unclassified';
    const source: SegmentSource = strokes.length ? 'review' : 'gap';
    const pause = strokes.length > 0 && b - a - bgOverlap(a, b) >= PAUSE_MS;
    if (pause) pauses.push({ t0: a, t1: b, target: rest });
    const marks = marksIn(a, b + 1);
    if (marks.length) {
      const m0 = marks[0];
      const m1 = Math.min(marks[marks.length - 1] + MARK_TAIL_MS, b);
      push(a, m0, rest, source, pause);
      push(m0, m1, 'marking', 'marking');
      push(m1, b, rest, source, pause);
    } else push(a, b, rest, source, pause);
  };

  let t = 0;
  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    fillGap(t, s.t0, i > 0 ? strokes[i - 1] : null, s);
    push(s.t0, s.t1, s.target, 'stroke');
    t = Math.max(t, s.t1);
  }
  fillTail(t, T);

  // ---- 백그라운드 구간은 미분류로 뺀다 ----
  let out = background.length ? carve(segs, background) : segs;

  // ---- 제한시간에서 나누고 이후는 초과 ----
  const L = input.timeLimitMs;
  if (L > 0 && L < T) {
    const split: Segment[] = [];
    for (const s of out) {
      if (s.t1 <= L) split.push(s);
      else if (s.t0 >= L) split.push({ ...s, overtime: true });
      else {
        split.push({ ...s, t1: L });
        split.push({ ...s, t0: L, overtime: true });
      }
    }
    out = split;
  }
  return { total: T, segments: out, strokes, background, pauses };
}

/** visibility hidden → visible 쌍. 짝이 없으면 끝까지 */
export function backgroundIntervals(events: SessionEvent[], T: number): [number, number][] {
  const vis = events.filter((e) => e.type === 'visibility').sort((a, b) => (a as { t: number }).t - (b as { t: number }).t);
  const out: [number, number][] = [];
  let hiddenAt: number | null = null;
  for (const e of vis) {
    if (e.type !== 'visibility') continue;
    if (e.state === 'hidden' && hiddenAt == null) hiddenAt = e.t;
    else if (e.state === 'visible' && hiddenAt != null) {
      out.push([hiddenAt, e.t]);
      hiddenAt = null;
    }
  }
  if (hiddenAt != null) out.push([hiddenAt, T]);
  return out
    .map(([a, b]): [number, number] => [clamp(a, 0, T), clamp(b, 0, T)])
    .filter(([a, b]) => b > a);
}

/** 구간 목록에서 bg 구간을 잘라내고 그 자리에 미분류 구간을 넣는다. */
function carve(segs: Segment[], bg: [number, number][]): Segment[] {
  const out: Segment[] = [];
  for (const s of segs) {
    let pieces: Segment[] = [s];
    for (const [a, b] of bg) {
      const nextPieces: Segment[] = [];
      for (const p of pieces) {
        if (p.target === 'unclassified' && p.source === 'background') {
          nextPieces.push(p);
          continue;
        }
        if (b <= p.t0 || a >= p.t1) {
          nextPieces.push(p);
          continue;
        }
        if (a > p.t0) nextPieces.push({ ...p, t1: a });
        nextPieces.push({ t0: Math.max(a, p.t0), t1: Math.min(b, p.t1), target: 'unclassified', source: 'background' });
        if (b < p.t1) nextPieces.push({ ...p, t0: b });
      }
      pieces = nextPieces;
    }
    out.push(...pieces);
  }
  // 이어진 백그라운드 조각은 합친다.
  const merged: Segment[] = [];
  for (const s of out) {
    const last = merged[merged.length - 1];
    if (last && last.source === 'background' && s.source === 'background' && last.t1 === s.t0) last.t1 = s.t1;
    else merged.push(s);
  }
  return merged;
}

/** 방문: 같은 대상에 귀속된 연속 구간 하나. 백그라운드는 방문을 끊지 않는다.
 * 방문 횟수를 셀 때는 마킹 구간도 빼고 센다 (metrics.ts). */
export interface Visit {
  target: TargetKey;
  t0: number;
  t1: number;
  ms: number;
}

export function visitsOf(segments: Segment[]): Visit[] {
  const out: Visit[] = [];
  for (const s of segments) {
    if (s.source === 'background') continue;
    const ms = s.t1 - s.t0;
    const last = out[out.length - 1];
    if (last && last.target === s.target) {
      last.t1 = s.t1;
      last.ms += ms;
    } else out.push({ target: s.target, t0: s.t0, t1: s.t1, ms });
  }
  return out;
}
