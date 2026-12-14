import { describe, expect, it } from 'vitest';
import { marksOf, nextMark } from './session';
import type { SessionEvent } from '../db/types';

describe('문항 표시', () => {
  it('마지막 상태만 남는다', () => {
    const ev: SessionEvent[] = [
      { type: 'mark', t: 1, no: 3, mark: 'review' },
      { type: 'omr', t: 2, no: 3, value: 2 },
      { type: 'mark', t: 3, no: 5, mark: 'review' },
      { type: 'mark', t: 4, no: 3, mark: 'unsure' },
      { type: 'mark', t: 5, no: 5, mark: null },
    ];
    expect(marksOf(ev)).toEqual({ 3: 'unsure' });
  });
  it('☆ → 다시 보기 → 헷갈림 → 해제', () => {
    expect(nextMark(undefined)).toBe('review');
    expect(nextMark('review')).toBe('unsure');
    expect(nextMark('unsure')).toBeNull();
  });
});
