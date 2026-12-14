import { describe, expect, it } from 'vitest';
import { detectEdition, examSubject, subjects, withQuestionCount } from './subjects';

const qs = (pts: number[]) => pts.map((points, i) => ({ no: i + 1, points }));

describe('다른 판 시험지 (2015 개정 고1 통합사회·과학 20문항)', () => {
  it('1~20번이 2·3점으로 합 50점이면 20문항 판', () => {
    const pts = [...Array(10).fill(2), ...Array(10).fill(3)];
    expect(detectEdition(subjects.social, qs(pts))).toBe(20);
    expect(detectEdition(subjects.science, qs(pts))).toBe(20);
  });
  it('합이 50점이 아니거나 번호가 빠지면 판단하지 않는다', () => {
    expect(detectEdition(subjects.social, qs(Array(20).fill(2)))).toBeUndefined();
    const gap = qs([...Array(10).fill(2), ...Array(10).fill(3)]).map((q) => (q.no === 7 ? { ...q, no: 21 } : q));
    expect(detectEdition(subjects.social, gap)).toBeUndefined();
  });
  it('기본 판(25문항)이나 판이 없는 과목은 그대로', () => {
    expect(detectEdition(subjects.social, qs([...Array(10).fill(1.5), ...Array(10).fill(2), ...Array(5).fill(2.5)]))).toBeUndefined();
    expect(detectEdition(subjects.history, qs([...Array(10).fill(2), ...Array(10).fill(3)]))).toBeUndefined();
  });
  it('시험지에 저장한 문항 수로 과목 설정을 바꾼다', () => {
    const s = examSubject({ subject: 'social', format: 'common', questionCount: 20 })!;
    expect(s.questionCount).toBe(20);
    expect(s.pointValues).toEqual([2, 3]);
    expect(examSubject({ subject: 'social', format: 'common' })!.questionCount).toBe(25);
    expect(withQuestionCount(subjects.social, 25)).toBe(subjects.social);
  });
});
