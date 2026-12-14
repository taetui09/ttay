import { describe, expect, it } from 'vitest';
import { estimateGrade } from './grade';

// 예: 1등급 88점(표점 131, 백분위 96) … 4등급 62점(표점 113, 백분위 60)
const cuts = [
  { grade: 1, raw: 88, std: 131, pct: 96 },
  { grade: 2, raw: 80, std: 125, pct: 89 },
  { grade: 3, raw: 71, std: 119, pct: 77 },
  { grade: 4, raw: 62, std: 113, pct: 60 },
];

describe('estimateGrade', () => {
  it('컷 이상이면 그 등급, 컷 점수 그대로면 입력한 표준점수·백분위', () => {
    expect(estimateGrade(80, cuts)).toMatchObject({ grade: 2, std: 125, pct: 89, toNext: { grade: 1, points: 8 } });
  });
  it('컷 사이 점수는 직선 보간', () => {
    expect(estimateGrade(84, cuts)).toMatchObject({ grade: 2, std: 128, pct: 93 });
  });
  it('1등급 컷 위는 연장 추정, 백분위는 100을 넘지 않음', () => {
    const e = estimateGrade(100, cuts)!;
    expect(e.grade).toBe(1);
    expect(e.std).toBe(140);
    expect(e.pct).toBe(100);
    expect(e.toNext).toBeNull();
  });
  it('입력한 가장 낮은 컷보다 낮으면 그 다음 등급', () => {
    expect(estimateGrade(50, cuts)).toMatchObject({ grade: 5, orLower: true, std: null, pct: null, toNext: { grade: 4, points: 12 } });
  });
  it('표준점수를 안 넣었으면 등급만', () => {
    expect(estimateGrade(75, [{ grade: 1, raw: 90 }, { grade: 2, raw: 70 }])).toMatchObject({ grade: 2, std: null, pct: null });
  });
  it('등급컷이 없으면 null', () => {
    expect(estimateGrade(75, [])).toBeNull();
  });
});

import { parseCutText } from '../components/GradeCutEditor';
describe('parseCutText', () => {
  it('등급 표시가 있으면 그 등급, 없으면 순서대로', () => {
    expect(parseCutText('1등급 88 131 96\n2등급 80 125 89')).toEqual([
      { grade: 1, raw: 88, std: 131, pct: 96 },
      { grade: 2, raw: 80, std: 125, pct: 89 },
    ]);
    expect(parseCutText('92\n85\n77')).toEqual([
      { grade: 1, raw: 92, std: undefined, pct: undefined },
      { grade: 2, raw: 85, std: undefined, pct: undefined },
      { grade: 3, raw: 77, std: undefined, pct: undefined },
    ]);
  });
});
