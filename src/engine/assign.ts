// SPEC 4-2: 획 → 문항 귀속 (순수 함수)
import type { NormRect, PassageSet, Question } from '../db/types';

/** 시간 귀속 대상. 문항 `q:<번호>`, 지문 세트 `set:<id>`, 마킹, 검토, 미분류 */
export type TargetKey = `q:${number}` | `set:${string}` | 'marking' | 'review' | 'unclassified';

export const qKey = (no: number): TargetKey => `q:${no}`;
export const setKey = (id: string): TargetKey => `set:${id}`;
export const isQuestionKey = (k: TargetKey): k is `q:${number}` => k.startsWith('q:');
export const isSetKey = (k: TargetKey): k is `set:${string}` => k.startsWith('set:');
export const keyNo = (k: TargetKey): number | null => (isQuestionKey(k) ? Number(k.slice(2)) : null);

export interface Regions {
  questions: Pick<Question, 'no' | 'page' | 'rects' | 'setId'>[];
  sets: Pick<PassageSet, 'id' | 'rects'>[];
}

/** 문항 박스의 페이지. Question.rects는 그 문항의 page에 있다. */
interface PageRect extends NormRect {
  page: number;
  target: TargetKey;
}

/** 페이지별 영역 목록 (자주 쓰므로 미리 만든다) */
export function indexRegions(r: Regions): Map<number, PageRect[]> {
  const map = new Map<number, PageRect[]>();
  const add = (pr: PageRect) => {
    let list = map.get(pr.page);
    if (!list) map.set(pr.page, (list = []));
    list.push(pr);
  };
  for (const q of r.questions) for (const rect of q.rects) add({ ...rect, page: q.page, target: qKey(q.no) });
  for (const s of r.sets) for (const rect of s.rects) add({ ...rect, target: setKey(s.id) });
  return map;
}

const inside = (r: NormRect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/** 점 하나가 속한 영역 */
export function regionAt(index: Map<number, PageRect[]>, page: number, x: number, y: number): TargetKey | null {
  const list = index.get(page);
  if (!list) return null;
  for (const r of list) if (inside(r, x, y)) return r.target;
  return null;
}

/** 점과 사각형 사이 거리 (안에 있으면 0) */
function distance(r: NormRect, x: number, y: number): number {
  const dx = x < r.x ? r.x - x : x > r.x + r.w ? x - (r.x + r.w) : 0;
  const dy = y < r.y ? r.y - y : y > r.y + r.h ? y - (r.y + r.h) : 0;
  return Math.hypot(dx, dy);
}

export interface StrokeLike {
  page: number;
  /** [x, y, ...] 정규화 좌표 */
  points: ArrayLike<number>[];
}

/** 같은 페이지·같은 단에서 가장 가까운 문항을 찾을 때의 거리 한도 (페이지 높이 대비) */
export const NEAR_LIMIT = 0.05;

/**
 * 획의 문항을 정한다.
 * 1. 점의 과반이 속한 영역 (국어 지문 영역이면 set:<id>)
 * 2. 같은 페이지·같은 단에서 가장 가까운 문항 (페이지 높이의 5% 이내)
 * 3. 직전 획의 문항
 * 셋 다 없으면 null
 */
export function assignStroke(stroke: StrokeLike, index: Map<number, PageRect[]>, prev: TargetKey | null): TargetKey | null {
  const pts = stroke.points;
  if (pts.length === 0) return prev;
  const counts = new Map<TargetKey, number>();
  let sx = 0;
  let sy = 0;
  for (const p of pts) {
    sx += p[0];
    sy += p[1];
    const t = regionAt(index, stroke.page, p[0], p[1]);
    if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  for (const [t, n] of counts) if (n * 2 > pts.length) return t;

  // 여백: 같은 페이지·같은 단의 가장 가까운 문항
  const cx = sx / pts.length;
  const cy = sy / pts.length;
  const list = index.get(stroke.page) ?? [];
  let best: PageRect | null = null;
  let bestD = Infinity;
  for (const r of list) {
    if (!isQuestionKey(r.target)) continue;
    if (!sameColumn(r, cx)) continue;
    const d = distance(r, cx, cy);
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  if (best && bestD <= NEAR_LIMIT) return best.target;
  return prev;
}

/** 같은 단: 영역의 가로 범위가 점의 x를 포함하거나, 영역 중심과 점이 페이지 중앙선의 같은 쪽 */
function sameColumn(r: NormRect, x: number): boolean {
  if (x >= r.x && x <= r.x + r.w) return true;
  return r.x + r.w / 2 < 0.5 === x < 0.5;
}
