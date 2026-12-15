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

import { cutsLookValid } from './cutText';
describe('등급컷 표 읽기 (캡처 OCR 글 포함)', () => {
  it('세로표: 등급 번호가 숫자만 있을 때', () => {
    const t = '2026학년도 9월 모의평가 등급컷\n등급 원점수 표준점수 백분위\n1 88 131 96\n2 80 125 89\n3 71 117 77';
    expect(parseCutText(t)).toEqual([
      { grade: 1, raw: 88, std: 131, pct: 96 },
      { grade: 2, raw: 80, std: 125, pct: 89 },
      { grade: 3, raw: 71, std: 117, pct: 77 },
    ]);
  });
  it('가로표: 원점수·표준점수·백분위 줄', () => {
    const t = '구분 1등급 2등급 3등급 4등급\n원점수 | 92 | 85 | 77 | 68\n표준점수 133 126 119 110\n백분위 96 89 77 60';
    expect(parseCutText(t)).toEqual([
      { grade: 1, raw: 92, std: 133, pct: 96 },
      { grade: 2, raw: 85, std: 126, pct: 89 },
      { grade: 3, raw: 77, std: 119, pct: 77 },
      { grade: 4, raw: 68, std: 110, pct: 60 },
    ]);
  });
  it('머리줄 1~8은 건너뛰고, OCR의 O는 0으로', () => {
    expect(parseCutText('1 2 3 4 5 6 7 8\n1등급 9O\n2등급 82').map((c) => c.raw)).toEqual([90, 82]);
  });
  it('원점수가 내려가야 맞는 표', () => {
    expect(cutsLookValid(parseCutText('1등급 88\n2등급 80'))).toBe(true);
    expect(cutsLookValid(parseCutText('1등급 80\n2등급 88'))).toBe(false);
  });
});

describe('블로그 등급컷 캡처 (작년컷 열·최고점 줄·상태 표시줄)', () => {
  it('머리줄 열 순서대로, 작년컷은 건너뜀', () => {
    const t = [
      '카카오톡 오후 7:41 12월 15일 화요일 Chrome 60',
      'm.blog.naver.com',
      '3/11',
      '국어 평균: 50.52 표준편차: 21.05',
      '등급 작년컷 원점수 표준점수 백분위',
      '최고점 100 100 147 99',
      '1 89 87 135 96',
      '2 81 78 126 89',
      '3 70 68 117 77',
      '4 59 57 106 60',
      '5 45 44 94 40',
      '6 32 32 82 23',
      '7 23 22 73 11',
      '8 17 18 69 4',
      '블로그 2025 고2 9모 등급컷',
    ].join('\n');
    const c = parseCutText(t);
    expect(c.map((x) => x.raw)).toEqual([87, 78, 68, 57, 44, 32, 22, 18]);
    expect(c[0]).toEqual({ grade: 1, raw: 87, std: 135, pct: 96 });
    expect(c[7]).toEqual({ grade: 8, raw: 18, std: 69, pct: 4 });
    expect(cutsLookValid(c)).toBe(true);
  });
});

import { suspiciousCells } from './cutText';
describe('순서가 어긋난 칸 찾기', () => {
  it('3등급 백분위 77을 17로 읽은 경우', () => {
    const c = parseCutText('1 87 135 96\n2 78 126 89\n3 68 117 17\n4 57 106 60\n5 44 94 40');
    expect(suspiciousCells(c)).toEqual(['3등급 백분위 17']);
    expect(suspiciousCells(parseCutText('1 87 135 96\n2 78 126 89\n3 68 117 77'))).toEqual([]);
  });
});
