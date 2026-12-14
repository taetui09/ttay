import { describe, expect, it } from 'vitest';
import { guessFromFirstPage } from './prepare';
import type { PageText } from '../engine/text';

const pg = (...strs: string[]): PageText => ({ page: 0, aspect: 1.41, items: strs.map((str, i) => ({ str, x: 0.1, y: 0.05 * i, w: 0.3, h: 0.01 })) });

describe('guessFromFirstPage', () => {
  it('교시로 과목, 머리글로 제목을 추정한다', () => {
    expect(guessFromFirstPage(pg('2026학년도 대학수학능력시험 9월 모의평가 문제지', '제 2 교시'))).toEqual({ subject: 'math', title: '2026 9월 모평' });
    expect(guessFromFirstPage(pg('2025학년도 대학수학능력시험 문제지', '제 1 교시'))).toEqual({ subject: 'korean', title: '2025 수능' });
  });
  it('"국어 영역" 텍스트가 있으면 그것을 쓴다', () => {
    expect(guessFromFirstPage(pg('국어 영역')).subject).toBe('korean');
  });
  it('모르면 비워 둔다', () => {
    expect(guessFromFirstPage(pg('아무 글'))).toEqual({ subject: undefined, title: undefined });
  });
});
