// 예상 등급·표준점수·백분위: 사용자가 입력한 그 시험의 등급컷으로 계산한다 (docs/DECISIONS.md).
import type { GradeCut } from '../db/types';

export interface GradeEstimate {
  grade: number;
  /** 등급컷 사이 점수는 직선 보간, 바깥은 가장 가까운 두 점으로 연장한 추정값 */
  std: number | null;
  pct: number | null;
  /** 입력한 가장 낮은 컷보다 낮아서 'N등급 이하'로만 말할 수 있음 (표준점수·백분위 추정 안 함) */
  orLower: boolean;
  /** 한 등급 위 컷까지 남은 점수 */
  toNext: { grade: number; points: number } | null;
}

export function validCuts(cuts: GradeCut[] | undefined): GradeCut[] {
  return (cuts ?? []).filter((c) => c.grade >= 1 && c.grade <= 8 && Number.isFinite(c.raw)).sort((a, b) => a.grade - b.grade);
}

function interpolate(points: [number, number][], x: number): number | null {
  if (points.length === 0) return null;
  const pts = [...points].sort((a, b) => a[0] - b[0]);
  if (pts.length === 1) return pts[0][0] === x ? pts[0][1] : null;
  let i = pts.findIndex((p) => p[0] >= x);
  if (i === -1) i = pts.length - 1; // 위쪽 바깥: 맨 위 두 점
  if (i === 0) i = 1; // 아래쪽 바깥: 맨 아래 두 점
  const [x0, y0] = pts[i - 1];
  const [x1, y1] = pts[i];
  if (x1 === x0) return y1;
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

export function estimateGrade(score: number, cuts: GradeCut[] | undefined): GradeEstimate | null {
  const cs = validCuts(cuts);
  if (!cs.length) return null;
  const hit = cs.find((c) => score >= c.raw);
  const grade = hit ? hit.grade : Math.min(9, cs[cs.length - 1].grade + 1);
  const stdPts = cs.filter((c) => c.std != null).map((c): [number, number] => [c.raw, c.std!]);
  const pctPts = cs.filter((c) => c.pct != null).map((c): [number, number] => [c.raw, c.pct!]);
  // 입력한 컷 범위 아래로는 연장하지 않는다 (분포가 직선이 아니라 크게 틀린다)
  const below = !hit;
  const std = below ? null : interpolate(stdPts, score);
  const pct = below ? null : interpolate(pctPts, score);
  const better = cs.find((c) => c.grade === grade - 1);
  return {
    grade,
    std: std == null ? null : Math.max(0, Math.round(std)),
    pct: pct == null ? null : Math.min(100, Math.max(0, Math.round(pct))),
    orLower: below && grade < 9,
    toNext: better ? { grade: better.grade, points: better.raw - score } : null,
  };
}
