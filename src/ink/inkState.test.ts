import { describe, expect, it } from 'vitest';
import { buildInkState, visibleStrokesOnPage } from './inkState';
import { farEnough, hitTestStrokes } from './geometry';
import type { InkEvent, StrokeEvent } from './types';

const stroke = (id: string, page = 0, pts: [number, number][] = [[0.1, 0.1], [0.2, 0.1]]): StrokeEvent => ({
  type: 'stroke', id, page, tool: 'pen', color: '#000', points: pts.map(([x, y], i) => [x, y, 0.5, i]),
});

describe('inkState', () => {
  it('되돌리기는 마지막 획을 없앤다', () => {
    const st = buildInkState([stroke('a'), stroke('b'), { type: 'undo', t: 10 }]);
    expect([...st.visible]).toEqual(['a']);
  });

  it('되돌리기는 지우개로 지운 획을 묶음 단위로 되살린다', () => {
    const ev: InkEvent[] = [
      stroke('a'), stroke('b'), stroke('c'),
      { type: 'erase', t: 5, strokeId: 'a', group: 'g1' },
      { type: 'erase', t: 6, strokeId: 'b', group: 'g1' },
      { type: 'undo', t: 7 },
    ];
    const st = buildInkState(ev);
    expect([...st.visible].sort()).toEqual(['a', 'b', 'c']);
  });

  it('되돌리기를 연달아 하면 지우기 → 획 순으로 거슬러 올라간다', () => {
    const st = buildInkState([
      stroke('a'), stroke('b'),
      { type: 'erase', t: 5, strokeId: 'a', group: 'g1' },
      { type: 'undo', t: 6 }, { type: 'undo', t: 7 },
    ]);
    expect([...st.visible]).toEqual(['a']);
  });

  it('되돌릴 것이 없으면 아무 일도 없다', () => {
    const st = buildInkState([{ type: 'undo', t: 1 }, stroke('a')]);
    expect([...st.visible]).toEqual(['a']);
  });

  it('이미 지운 획을 또 지우면 무시한다', () => {
    const st = buildInkState([
      stroke('a'), stroke('b'),
      { type: 'erase', t: 1, strokeId: 'a', group: 'g1' },
      { type: 'erase', t: 2, strokeId: 'a', group: 'g2' },
      { type: 'undo', t: 3 },
    ]);
    expect([...st.visible].sort()).toEqual(['a', 'b']);
  });

  it('페이지별로 보이는 획만 돌려준다', () => {
    const st = buildInkState([stroke('a', 0), stroke('b', 1), stroke('c', 1)]);
    expect(visibleStrokesOnPage(st, 1).map((s) => s.id)).toEqual(['b', 'c']);
  });
});

describe('geometry', () => {
  it('0.5px 미만 이동은 건너뛴다', () => {
    expect(farEnough(0, 0, 0.3, 0.3)).toBe(false);
    expect(farEnough(0, 0, 0.5, 0)).toBe(true);
  });

  it('지우개는 선분 근처의 획만 맞힌다', () => {
    const s = stroke('a', 0, [[0.1, 0.5], [0.9, 0.5]]);
    // 페이지 1000×1000 기준 선분 y=500
    expect(hitTestStrokes([s], 500, 505, 1000, 1000, 4, () => 2)).toEqual(['a']);
    expect(hitTestStrokes([s], 500, 520, 1000, 1000, 4, () => 2)).toEqual([]);
  });
});
