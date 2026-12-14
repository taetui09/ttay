import type { StrokeEvent } from './types';

/** 이 거리(CSS px)보다 가까운 점은 버린다 (SPEC 6장: 0.5px 미만 생략) */
export const MIN_POINT_DIST_PX = 0.5;

export function farEnough(ax: number, ay: number, bx: number, by: number, min = MIN_POINT_DIST_PX): boolean {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy >= min * min;
}

function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const ex = px - ax - t * dx;
  const ey = py - ay - t * dy;
  return ex * ex + ey * ey;
}

/**
 * 페이지 CSS 크기(w×h) 기준으로 (px, py)에서 radius 안에 닿는 획을 찾는다.
 * 지우개 판정용. strokeRadius(s)는 그 획의 화면상 반지름.
 */
export function hitTestStrokes(
  strokes: Iterable<StrokeEvent>,
  px: number,
  py: number,
  w: number,
  h: number,
  radius: number,
  strokeRadius: (s: StrokeEvent) => number,
): string[] {
  const hits: string[] = [];
  for (const s of strokes) {
    const r = radius + strokeRadius(s);
    const r2 = r * r;
    const pts = s.points;
    if (pts.length === 1) {
      const dx = pts[0][0] * w - px;
      const dy = pts[0][1] * h - py;
      if (dx * dx + dy * dy <= r2) hits.push(s.id);
      continue;
    }
    for (let i = 1; i < pts.length; i++) {
      if (segDist2(px, py, pts[i - 1][0] * w, pts[i - 1][1] * h, pts[i][0] * w, pts[i][1] * h) <= r2) {
        hits.push(s.id);
        break;
      }
    }
  }
  return hits;
}
