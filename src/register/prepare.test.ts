import { describe, expect, it } from 'vitest';
import { guessFromFirstPage } from './prepare';
import type { PageText } from '../engine/text';

const pg = (...strs: string[]): PageText => ({ page: 0, aspect: 1.41, items: strs.map((str, i) => ({ str, x: 0.1, y: 0.05 * i, w: 0.3, h: 0.01 })) });

describe('guessFromFirstPage', () => {
  it('교시로 과목, 머리글로 제목을 추정한다', () => {
    expect(guessFromFirstPage(pg('2026학년도 대학수학능력시험 9월 모의평가 문제지', '제 2 교시'))).toMatchObject({ subject: 'math', title: '2026 9월 모평', format: 'elective' });
    expect(guessFromFirstPage(pg('2025학년도 대학수학능력시험 문제지', '제 1 교시'))).toMatchObject({ subject: 'korean', title: '2025 수능' });
  });
  it('"국어 영역" 텍스트가 있으면 그것을 쓴다', () => {
    expect(guessFromFirstPage(pg('국어 영역')).subject).toBe('korean');
  });
  it('모르면 비워 둔다', () => {
    expect(guessFromFirstPage(pg('아무 글'))).toEqual({ subject: undefined, title: undefined, level: undefined, format: undefined });
  });
  it('고1·2 학평은 학년과 공통형', () => {
    expect(guessFromFirstPage(pg('2025년 3월 고1 전국연합학력평가 문제지', '제 2 교시'))).toMatchObject({ subject: 'math', title: '2025 3월 고1 학평', level: 1, format: 'common' });
    expect(guessFromFirstPage(pg('2025학년도 6월 고2 전국연합학력평가', '국어 영역'))).toMatchObject({ level: 2, format: 'common' });
  });
  it('2028학년도 이후는 공통형 (고3 학평은 다음 해 학년도)', () => {
    expect(guessFromFirstPage(pg('2028학년도 대학수학능력시험 문제지', '제 2 교시'))).toMatchObject({ title: '2028 수능', format: 'common' });
    expect(guessFromFirstPage(pg('2027년 3월 고3 전국연합학력평가 문제지'))).toMatchObject({ level: 3, format: 'common' });
    expect(guessFromFirstPage(pg('2026년 3월 고3 전국연합학력평가 문제지'))).toMatchObject({ level: 3, format: 'elective' });
  });
  it('통합사회·통합과학·한국사 (4교시는 과목 이름으로만)', () => {
    expect(guessFromFirstPage(pg('사회탐구 영역 (통합사회)', '2026학년도 6월 고1 전국연합학력평가 문제지', '제 4 교시'))).toMatchObject({
      subject: 'social',
      title: '2026 6월 고1 학평',
      level: 1,
      format: 'common',
    });
    expect(guessFromFirstPage(pg('과학탐구 영역 (통합과학)', '제 4 교시')).subject).toBe('science');
    expect(guessFromFirstPage(pg('한국사 영역', '제 4 교시')).subject).toBe('history');
    expect(guessFromFirstPage(pg('제 4 교시')).subject).toBeUndefined();
  });
});
