import { getStroke, type StrokeOptions } from 'perfect-freehand';
import type { InkPoint, InkTool, StrokeEvent } from './types';

/** 굵기는 페이지 너비에 대한 비율로 정의해서 확대해도 종이 위 굵기가 같게 한다. */
export const TOOL_SIZE: Record<InkTool, number> = {
  pen: 0.0032,
  highlighter: 0.02,
};

export const HIGHLIGHT_COLOR = '#ffd400';
export const HIGHLIGHT_ALPHA = 0.35;

const PEN_OPTIONS: StrokeOptions = {
  thinning: 0.55,
  smoothing: 0.5,
  streamline: 0.3,
  simulatePressure: false,
  start: { taper: 0, cap: true },
  end: { taper: 0, cap: true },
};

const HIGHLIGHTER_OPTIONS: StrokeOptions = {
  thinning: 0,
  smoothing: 0.5,
  streamline: 0.4,
  simulatePressure: false,
};

/** 고를 수 있는 굵기 (페이지 너비 대비). 가운데가 기본값 */
export const PEN_SIZES = [0.0016, 0.0024, 0.0032, 0.0044, 0.006];
export const HIGHLIGHTER_SIZES = [0.012, 0.02, 0.03];

/** 화면상 획 반지름(px). 지우개 판정용. */
export function strokeRadiusPx(tool: InkTool, pageCssW: number, size?: number): number {
  return ((size ?? TOOL_SIZE[tool]) * pageCssW) / 2;
}

function outlinePath(points: number[][]): Path2D {
  const p = new Path2D();
  if (points.length === 0) return p;
  p.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length - 1; i++) {
    // 이웃 점의 중점을 잇는 2차 곡선으로 부드럽게
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    p.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  p.closePath();
  return p;
}

/**
 * 정규화 좌표의 점들을 ctx에 그린다.
 * w, h: 페이지를 그릴 크기(캔버스 픽셀이든 CSS px든 ctx 기준), ox, oy: 페이지 원점.
 */
export function drawStroke(
  ctx: CanvasRenderingContext2D,
  tool: InkTool,
  color: string,
  pts: InkPoint[],
  w: number,
  h: number,
  ox = 0,
  oy = 0,
  last = true,
  sizeRatio?: number,
) {
  if (pts.length === 0) return;
  const input = pts.map(([x, y, p]) => [ox + x * w, oy + y * h, p || 0.5]);
  const size = (sizeRatio ?? TOOL_SIZE[tool]) * w;
  const outline = getStroke(input, { ...(tool === 'pen' ? PEN_OPTIONS : HIGHLIGHTER_OPTIONS), size, last });
  ctx.save();
  if (tool === 'highlighter') {
    ctx.globalAlpha = HIGHLIGHT_ALPHA;
    ctx.globalCompositeOperation = 'multiply';
  }
  ctx.fillStyle = color;
  ctx.fill(outlinePath(outline));
  ctx.restore();
}

export function drawStrokes(ctx: CanvasRenderingContext2D, strokes: StrokeEvent[], w: number, h: number) {
  // 형광펜을 먼저 그려서 펜 글씨가 위에 오게 한다.
  for (const s of strokes) if (s.tool === 'highlighter') drawStroke(ctx, s.tool, s.color, s.points, w, h, 0, 0, true, s.size);
  for (const s of strokes) if (s.tool === 'pen') drawStroke(ctx, s.tool, s.color, s.points, w, h, 0, 0, true, s.size);
}
