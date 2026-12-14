import { describe, expect, it } from 'vitest';
import { detectRegions, longestIncreasing } from './detectRegions';
import { detectEdition, subjects } from '../config/subjects';
import type { PageText, TextItem } from './text';
import math from './__fixtures__/math-2026-09.json';
import korean from './__fixtures__/korean-2026-09.json';
import mathOcr from './__fixtures__/math-2026-09-ocr.json';
import social from './__fixtures__/social-g1-2026-06.json';
import social25 from './__fixtures__/social-g1-2025-10.json';
import history25 from './__fixtures__/history-g1-2025-10.json';
import science24 from './__fixtures__/science-g1-2024-10.json';

// 실제 2026학년도 9월 모의평가 PDF에서 뽑은 텍스트 항목 (본문은 ■로 가림)
const mathPages = math.pages as PageText[];
const koreanPages = korean.pages as PageText[];

const nos = (r: { questions: { no: number }[] }) => r.questions.map((q) => q.no);
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const totalPoints = (r: { questions: { points: number }[] }) => r.questions.reduce((a, q) => a + q.points, 0);

describe('detectRegions: 2026 9월 모평 수학', () => {
  for (const elective of ['probability', 'calculus', 'geometry']) {
    it(`${elective}: 1~30번이 순서대로 모두 나온다`, () => {
      const r = detectRegions(mathPages, { subject: subjects.math, elective });
      expect(r.missing).toEqual([]);
      expect(nos(r)).toEqual(range(1, 30));
      expect(totalPoints(r)).toBe(100);
    });
  }

  it('선택과목 페이지를 인식해서 고른 과목만 남긴다', () => {
    const r = detectRegions(mathPages, { subject: subjects.math, elective: 'calculus' });
    expect(r.electivesFound).toEqual(['probability', 'calculus', 'geometry']);
    expect(r.pages).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 12, 13, 14, 15]);
    expect(r.questions.filter((q) => q.no >= 23).every((q) => q.page >= 12 && q.page <= 15)).toBe(true);
  });

  it('배점 [2점][3점][4점]을 읽는다', () => {
    const r = detectRegions(mathPages, { subject: subjects.math, elective: 'calculus' });
    const pts = Object.fromEntries(r.questions.map((q) => [q.no, q.points]));
    expect([pts[1], pts[2], pts[3], pts[9], pts[15], pts[16], pts[22], pts[23], pts[30]]).toEqual([2, 2, 3, 4, 4, 3, 4, 2, 4]);
  });

  it('문항 유형: 16~22, 29~30은 단답형', () => {
    const r = detectRegions(mathPages, { subject: subjects.math, elective: 'calculus' });
    const short = r.questions.filter((q) => q.type === 'short').map((q) => q.no);
    expect(short).toEqual([16, 17, 18, 19, 20, 21, 22, 29, 30]);
  });

  it('같은 단의 문항 영역은 겹치지 않고, 다음 문항 직전에서 끝난다', () => {
    const r = detectRegions(mathPages, { subject: subjects.math, elective: 'calculus' });
    const q1 = r.questions[0].rects[0];
    const q2 = r.questions[1].rects[0];
    expect(r.questions[0].page).toBe(0);
    expect(q1.y + q1.h).toBeCloseTo(q2.y, 5);
    expect(q1.x).toBeLessThan(0.5);
    expect(r.questions[2].rects[0].x).toBeGreaterThan(0.4); // 3번은 오른쪽 단
  });
});

describe('detectRegions: 2026 9월 모평 국어', () => {
  for (const elective of ['speech', 'language']) {
    it(`${elective}: 1~45번이 모두 나오고 배점 합은 100`, () => {
      const r = detectRegions(koreanPages, { subject: subjects.korean, elective });
      expect(r.missing).toEqual([]);
      expect(nos(r)).toEqual(range(1, 45));
      expect(totalPoints(r)).toBe(100);
    });
  }

  it('공통 영역의 지문 세트와 소속 문항', () => {
    const r = detectRegions(koreanPages, { subject: subjects.korean, elective: 'speech' });
    const common = r.sets.filter((s) => s.to <= 34).map((s) => `${s.from}-${s.to}`);
    expect(common).toEqual(['1-3', '4-9', '10-13', '14-17', '18-21', '22-26', '27-30', '31-34']);
    for (let n = 1; n <= 34; n++) expect(r.questions[n - 1].setId).toBeDefined();
    expect(r.questions[0].setId).toBe('set-1-3');
  });

  it('지문이 단·페이지를 넘어가면 여러 조각으로 저장한다', () => {
    const r = detectRegions(koreanPages, { subject: subjects.korean, elective: 'speech' });
    const s = r.sets.find((x) => x.id === 'set-22-26')!;
    expect(s.rects.map((x) => x.page)).toEqual([6, 7, 7]);
  });

  it('화작을 고르면 언매 페이지가 빠진다', () => {
    const r = detectRegions(koreanPages, { subject: subjects.korean, elective: 'speech' });
    expect(r.electivesFound).toEqual(['speech', 'language']);
    expect(r.pages).toEqual(range(0, 15));
    const r2 = detectRegions(koreanPages, { subject: subjects.korean, elective: 'language' });
    expect(r2.pages).toEqual([...range(0, 11), ...range(16, 19)]);
  });

  it('선택과목을 고르지 않으면 같은 번호가 반복되어도 증가하는 가장 긴 수열만 남긴다', () => {
    const r = detectRegions(koreanPages, { subject: subjects.korean });
    expect(nos(r)).toEqual(range(1, 45));
    expect(r.pages).toEqual(range(0, 19));
  });
});

// ---------- 합성 데이터 ----------

const item = (str: string, x: number, y: number, w = 0.02, h = 0.011): TextItem => ({ str, x, y, w, h });
const page = (n: number, items: TextItem[]): PageText => ({ page: n, aspect: 1.414, items });

describe('detectRegions: 규칙', () => {
  it('본문 속 "1." 같은 오탐은 걸러진다', () => {
    const pages = [
      page(0, [
        item('1.', 0.1, 0.2), item('문제', 0.13, 0.2, 0.3),
        item('2.', 0.1, 0.5), item('문제', 0.13, 0.5, 0.3),
        item('1.', 0.1, 0.6), item('본문 속 목록', 0.13, 0.6, 0.3), // 오탐
        item('3.', 0.55, 0.2), item('문제', 0.58, 0.2, 0.3),
      ]),
    ];
    const r = detectRegions(pages, { subject: subjects.math });
    expect(nos(r)).toEqual([1, 2, 3]);
    expect(r.missing).toEqual(range(4, 30));
  });

  it('단의 왼쪽 끝에서 3% 넘게 떨어진 번호는 후보가 아니다', () => {
    const pages = [page(0, [item('1.', 0.1, 0.2), item('문제', 0.13, 0.2, 0.3), item('2.', 0.2, 0.5), item('x', 0.23, 0.5, 0.2)])];
    expect(nos(detectRegions(pages, { subject: subjects.math }))).toEqual([1]);
  });

  it('머리말(상단 8%)과 꼬리말(하단 5%)의 번호는 무시한다', () => {
    const pages = [page(0, [item('1.', 0.1, 0.03), item('2.', 0.1, 0.3), item('3.', 0.1, 0.97)])];
    expect(nos(detectRegions(pages, { subject: subjects.math }))).toEqual([2]);
  });

  it('여러 항목으로 쪼개진 지문 표시 [ 1 ～ 3 ]와 배점 [ 3 점 ]을 합쳐서 읽는다', () => {
    const pages = [
      page(0, [
        item('[', 0.1, 0.2, 0.004), item('1', 0.104, 0.2, 0.009), item('～', 0.113, 0.2, 0.013), item('3', 0.126, 0.2, 0.009), item(']', 0.135, 0.2, 0.004),
        item('지문', 0.15, 0.2, 0.2),
        item('1.', 0.1, 0.6), item('값은? [3', 0.13, 0.6, 0.1), item('점', 0.23, 0.6, 0.012), item(']', 0.242, 0.6, 0.004),
        item('2.', 0.55, 0.2), item('3.', 0.55, 0.5),
      ]),
    ];
    const r = detectRegions(pages, { subject: subjects.korean });
    expect(r.sets.map((s) => s.id)).toEqual(['set-1-3']);
    expect(r.questions.map((q) => q.setId)).toEqual(['set-1-3', 'set-1-3', 'set-1-3']);
    expect(r.questions[0].points).toBe(3);
    expect(r.questions[1].points).toBe(2); // 표시 없으면 국어 기본 2점
    const s = r.sets[0].rects;
    expect(s).toHaveLength(1);
    expect(s[0].y + s[0].h).toBeCloseTo(r.questions[0].rects[0].y, 5); // 지문은 첫 문항 직전까지
  });

  it('선택과목 머리글이 없는 시험지(2028 구조)는 페이지를 거르지 않는다', () => {
    const pages = [page(0, [item('1.', 0.1, 0.2)]), page(1, [item('2.', 0.1, 0.2)])];
    const r = detectRegions(pages, { subject: subjects.math, elective: 'calculus' });
    expect(r.electivesFound).toEqual([]);
    expect(r.pages).toEqual([0, 1]);
    expect(nos(r)).toEqual([1, 2]);
  });

  it('수학은 지문 세트를 만들지 않는다', () => {
    const pages = [page(0, [item('[1～3]', 0.1, 0.15, 0.05), item('1.', 0.1, 0.2)])];
    expect(detectRegions(pages, { subject: subjects.math }).sets).toEqual([]);
  });
});

describe('longestIncreasing', () => {
  it('가장 긴 증가 수열, 같은 길이면 번호가 촘촘한 쪽', () => {
    const v = [1, 2, 1, 3, 4, 2, 5];
    expect(longestIncreasing(v).map((i) => v[i])).toEqual([1, 2, 3, 4, 5]);
    const w = [1, 9, 2, 3];
    expect(longestIncreasing(w).map((i) => w[i])).toEqual([1, 2, 3]);
  });
});

describe('detectRegions: OCR 결과 (스캔 PDF)', () => {
  // 수학 1~8쪽(공통 1~22번)을 저해상도 이미지로 만든 스캔본의 실제 OCR 결과
  const ocrPages = (mathOcr as { pages: PageText[] }).pages;

  it('OCR 잡음이 있어도 대부분의 번호를 찾고, 50% 기준을 넘는다', () => {
    const r = detectRegions(ocrPages, { subject: subjects.math, ocr: true });
    const found = nos(r);
    expect(found.length).toBeGreaterThanOrEqual(18);
    expect(found.every((n) => n <= 22)).toBe(true);
    expect([...found].sort((a, b) => a - b)).toEqual(found); // 순서대로
    expect(found.length).toBeGreaterThan(subjects.math.questionCount * 0.5);
  });

  it('번호 뒤 마침표가 쉼표로 읽힌 "3,"은 OCR 모드에서만 받는다', () => {
    expect(nos(detectRegions(ocrPages, { subject: subjects.math, ocr: true }))).toContain(3);
    expect(nos(detectRegions(ocrPages, { subject: subjects.math }))).not.toContain(3);
  });
});

// 2026학년도 6월 고1 학평 통합사회 (EBSi 공개 문제지, 본문은 가림). 3쪽 오른쪽 단은 지도·표 때문에 줄 시작이 안쪽에 몰려 있다.

describe('detectRegions: 2026 6월 고1 통합사회', () => {
  it('1~25번과 배점 1.5·2·2.5점 (합 50)', () => {
    const r = detectRegions(social.pages as PageText[], { subject: subjects.social });
    expect(r.missing).toEqual([]);
    expect(nos(r)).toEqual(range(1, 25));
    expect(totalPoints(r)).toBe(50);
    expect(new Set(r.questions.map((q) => q.points))).toEqual(new Set([1.5, 2, 2.5]));
  });
});

// 둘째 쪽부터 문항 번호가 머리말 제목 바로 아래(쪽 번호 상자와 거의 맞닿게) 붙어 있는 시험지
describe('detectRegions: 2025 10월 고1 학평 (머리말에 붙은 문항 번호)', () => {
  it('통합사회 1~25번, 합 50점', () => {
    const r = detectRegions(social25.pages as PageText[], { subject: subjects.social });
    expect(r.missing).toEqual([]);
    expect(nos(r)).toEqual(range(1, 25));
    expect(totalPoints(r)).toBe(50);
  });
  it('한국사 1~20번, 2·3점 합 50점', () => {
    const r = detectRegions(history25.pages as PageText[], { subject: subjects.history });
    expect(r.missing).toEqual([]);
    expect(nos(r)).toEqual(range(1, 20));
    expect(totalPoints(r)).toBe(50);
    expect(new Set(r.questions.map((q) => q.points))).toEqual(new Set([2, 3]));
  });
});

describe('detectRegions: 2024 10월 고1 통합과학 (2015 개정, 20문항)', () => {
  it('1~20번, 2·3점 합 50점 → 20문항 판으로 알아본다', () => {
    const r = detectRegions(science24.pages as PageText[], { subject: subjects.science });
    expect(nos(r)).toEqual(range(1, 20));
    expect(totalPoints(r)).toBe(50);
    expect(detectEdition(subjects.science, r.questions)).toBe(20);
  });
});
