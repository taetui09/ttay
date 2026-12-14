// SPEC 4-5 테스트 케이스: assignStroke, buildTimeline, 지표
import { describe, expect, it } from 'vitest';
import type { Question, PassageSet, SessionEvent } from '../db/types';
import type { StrokeEvent } from '../ink/types';
import { assignStroke, indexRegions } from './assign';
import { buildTimeline, visitsOf, PAUSE_MS, type Timeline } from './timeline';
import { computeMetrics, weightedAverage } from './metrics';
import { defaultReferenceTimes } from '../db/db';

const S = 1000;
const MIN = 60 * S;

// 페이지 0: 왼쪽 단에 1·2번, 오른쪽 단에 지문 S(4~5번)와 4·5번. 페이지 1: 3번
const questions: Question[] = [
  { no: 1, page: 0, rects: [{ x: 0.05, y: 0.1, w: 0.4, h: 0.3 }], points: 2, type: 'choice' },
  { no: 2, page: 0, rects: [{ x: 0.05, y: 0.45, w: 0.4, h: 0.3 }], points: 3, type: 'choice' },
  { no: 3, page: 1, rects: [{ x: 0.05, y: 0.1, w: 0.4, h: 0.3 }], points: 4, type: 'choice' },
  { no: 4, page: 0, rects: [{ x: 0.55, y: 0.5, w: 0.4, h: 0.2 }], points: 2, type: 'choice', setId: 'S' },
  { no: 5, page: 0, rects: [{ x: 0.55, y: 0.72, w: 0.4, h: 0.2 }], points: 2, type: 'choice', setId: 'S' },
];
const sets: PassageSet[] = [{ id: 'S', from: 4, to: 5, rects: [{ page: 0, x: 0.55, y: 0.1, w: 0.4, h: 0.38 }] }];
const index = indexRegions({ questions, sets });

let seq = 0;
/** (x, y) 근처에 짧은 가로 획. t0~t1 동안 n개 점 */
function stroke(page: number, x: number, y: number, t0: number, t1: number, n = 6): StrokeEvent {
  const points: StrokeEvent['points'] = [];
  for (let i = 0; i < n; i++) points.push([x + (0.02 * i) / (n - 1), y, 0.5, t0 + ((t1 - t0) * i) / (n - 1)]);
  return { type: 'stroke', id: `s${++seq}`, page, tool: 'pen', color: '#111', points };
}
const inQ = (no: number, t0: number, t1: number) => {
  const q = questions.find((x) => x.no === no)!;
  const r = q.rects[0];
  return stroke(q.page, r.x + 0.1, r.y + 0.1, t0, t1);
};

function tl(events: SessionEvent[], durationMs: number, timeLimitMs = 100 * MIN): Timeline {
  return buildTimeline({ events, durationMs, timeLimitMs, questions, sets });
}
const sum = (t: Timeline) => t.segments.reduce((a, s) => a + (s.t1 - s.t0), 0);
const timeOf = (t: Timeline, target: string) => t.segments.filter((s) => s.target === target).reduce((a, s) => a + (s.t1 - s.t0), 0);
function expectCovers(t: Timeline) {
  expect(sum(t)).toBeCloseTo(t.total, 6);
  let cur = 0;
  for (const s of t.segments) {
    expect(s.t0).toBeCloseTo(cur, 6);
    expect(s.t1).toBeGreaterThan(s.t0);
    cur = s.t1;
  }
  expect(cur).toBeCloseTo(t.total, 6);
}

describe('assignStroke', () => {
  it('점의 과반이 속한 문항', () => {
    expect(assignStroke(inQ(2, 0, 100), index, null)).toBe('q:2');
  });
  it('과반이 안 되면 영역 밖으로 보고 가까운 문항을 찾는다', () => {
    // 6개 점 중 3개만 1번 안 (과반 아님) → 같은 단 가장 가까운 문항 = 1번 (거리 0)
    const s: StrokeEvent = { ...inQ(1, 0, 100), points: [[0.3, 0.2, 0.5, 0], [0.31, 0.2, 0.5, 1], [0.32, 0.2, 0.5, 2], [0.3, 0.42, 0.5, 3], [0.31, 0.42, 0.5, 4], [0.32, 0.42, 0.5, 5]] };
    expect(assignStroke(s, index, 'q:3')).toBe('q:1');
  });
  it('국어 지문 영역의 획은 set:<id>', () => {
    expect(assignStroke(stroke(0, 0.6, 0.2, 0, 10), index, null)).toBe('set:S');
  });
  it('여백: 같은 단 5% 이내의 가장 가까운 문항', () => {
    // 1번 박스 아래 끝(0.4)에서 0.03 아래 (2번 위 끝 0.45와는 0.02… 2번이 더 가깝다)
    expect(assignStroke(stroke(0, 0.2, 0.43, 0, 10), index, null)).toBe('q:2');
    expect(assignStroke(stroke(0, 0.2, 0.415, 0, 10), index, null)).toBe('q:1');
  });
  it('여백이 멀면 직전 획의 문항', () => {
    expect(assignStroke(stroke(0, 0.2, 0.9, 0, 10), index, 'q:3')).toBe('q:3');
    expect(assignStroke(stroke(0, 0.2, 0.9, 0, 10), index, null)).toBeNull();
  });
  it('다른 단의 문항은 가까워도 고르지 않는다', () => {
    // 왼쪽 단 오른쪽 여백(x 0.47) — 오른쪽 단 지문/문항과 가로로 가깝지만 같은 단(왼쪽)인 1번
    expect(assignStroke(stroke(0, 0.47, 0.2, 0, 10), index, null)).toBe('q:1');
  });
});

describe('buildTimeline', () => {
  it('획이 한 문항에만 있으면 전체가 그 문항 (마지막 획 뒤는 검토)', () => {
    const t = tl([inQ(1, 10 * S, 20 * S), inQ(1, 30 * S, 40 * S)], 60 * S);
    expectCovers(t);
    expect(timeOf(t, 'q:1')).toBe(40 * S); // 첫 획 이전도 첫 획의 문항
    expect(timeOf(t, 'review')).toBe(20 * S);
  });

  it('빈 구간은 다음 획의 문항, 오갔다가 돌아오면 재방문', () => {
    const t = tl([inQ(1, 0, 10 * S), inQ(2, 20 * S, 30 * S), inQ(1, 40 * S, 50 * S), inQ(2, 60 * S, 70 * S), inQ(1, 80 * S, 90 * S)], 90 * S);
    expectCovers(t);
    expect(timeOf(t, 'q:1')).toBe(10 * S + 20 * S + 20 * S);
    expect(timeOf(t, 'q:2')).toBe(40 * S);
    const m = computeMetrics(t, { subject: 'math', questions, sets, answers: {}, reference: defaultReferenceTimes, timeLimitMs: 100 * MIN });
    expect(m.questions.find((q) => q.no === 1)!.visits).toBe(3);
    expect(m.questions.find((q) => q.no === 1)!.revisits).toBe(2);
    expect(m.questions.find((q) => q.no === 2)!.revisits).toBe(1);
  });

  it('여백에 쓴 획은 가까운 문항 또는 직전 획의 문항', () => {
    const t = tl([inQ(3, 0, 10 * S), stroke(1, 0.2, 0.9, 20 * S, 30 * S)], 30 * S);
    expectCovers(t);
    expect(t.strokes[1].target).toBe('q:3');
    expect(timeOf(t, 'q:3')).toBe(30 * S);
  });

  it('처음 획이 어디에도 속하지 않으면 다음 획의 문항', () => {
    const t = tl([stroke(0, 0.2, 0.95, 0, 5 * S), inQ(2, 10 * S, 20 * S)], 20 * S);
    expect(t.strokes[0].target).toBe('q:2');
    expect(timeOf(t, 'q:2')).toBe(20 * S);
  });

  it('긴 정지: 120초 이상 빈 구간은 귀속은 그대로, pause 플래그', () => {
    const t = tl([inQ(1, 0, 10 * S), inQ(2, 10 * S + PAUSE_MS, 10 * S + PAUSE_MS + 5 * S)], 10 * S + PAUSE_MS + 5 * S);
    expectCovers(t);
    const gap = t.segments.find((s) => s.source === 'gap')!;
    expect(gap.target).toBe('q:2');
    expect(gap.pause).toBe(true);
    const short = tl([inQ(1, 0, 10 * S), inQ(2, 30 * S, 40 * S)], 40 * S);
    expect(short.segments.some((s) => s.pause)).toBe(false);
  });

  it('빈 구간 중 보이는 페이지가 바뀌면 그 시점에서 나눈다', () => {
    const events: SessionEvent[] = [
      inQ(1, 0, 10 * S),
      { type: 'viewport', t: 15 * S, page: 0, y0: 0.2, y1: 0.8 }, // 같은 페이지 안 스크롤은 무시
      { type: 'viewport', t: 25 * S, page: 1, y0: 0, y1: 0.6 },
      inQ(3, 40 * S, 50 * S),
    ];
    const t = tl(events, 50 * S);
    expectCovers(t);
    expect(timeOf(t, 'q:1')).toBe(10 * S + 15 * S);
    expect(timeOf(t, 'q:3')).toBe(15 * S + 10 * S);
  });

  it('빈 구간의 OMR 입력은 첫 입력 ~ 마지막 입력 + 5초를 마킹으로', () => {
    const events: SessionEvent[] = [
      inQ(1, 0, 10 * S),
      { type: 'omr', t: 20 * S, no: 1, value: 3 },
      { type: 'omr', t: 22 * S, no: 1, value: 4 },
      inQ(2, 60 * S, 70 * S),
    ];
    const t = tl(events, 70 * S);
    expectCovers(t);
    expect(timeOf(t, 'marking')).toBe(7 * S);
    expect(timeOf(t, 'q:2')).toBe(10 * S + 33 * S + 10 * S);
  });

  it('마지막 획 이후는 마킹 또는 검토', () => {
    const events: SessionEvent[] = [inQ(1, 0, 10 * S), { type: 'omr', t: 30 * S, no: 1, value: 2 }];
    const t = tl(events, 60 * S);
    expectCovers(t);
    expect(timeOf(t, 'review')).toBe(20 * S + 25 * S);
    expect(timeOf(t, 'marking')).toBe(5 * S);
  });

  it('백그라운드 시간은 미분류로 빠지고, 방문 수에 영향이 없다', () => {
    const events: SessionEvent[] = [
      inQ(1, 0, 10 * S),
      { type: 'visibility', t: 20 * S, state: 'hidden' },
      { type: 'visibility', t: 200 * S, state: 'visible' },
      inQ(1, 210 * S, 220 * S),
    ];
    const t = tl(events, 220 * S);
    expectCovers(t);
    expect(timeOf(t, 'unclassified')).toBe(180 * S);
    expect(timeOf(t, 'q:1')).toBe(40 * S);
    // 빈 구간 200초 중 180초가 백그라운드라서 긴 정지가 아니다
    expect(t.segments.some((s) => s.pause)).toBe(false);
    expect(visitsOf(t.segments).filter((v) => v.target === 'q:1')).toHaveLength(1);
  });

  it('짝 없는 hidden은 끝까지 미분류', () => {
    const t = tl([inQ(1, 0, 10 * S), { type: 'visibility', t: 30 * S, state: 'hidden' }], 100 * S);
    expectCovers(t);
    expect(timeOf(t, 'unclassified')).toBe(70 * S);
  });

  it('제한시간 이후 구간은 overtime', () => {
    const t = tl([inQ(1, 0, 10 * S), inQ(2, 50 * S, 70 * S)], 80 * S, 60 * S);
    expectCovers(t);
    const over = t.segments.filter((s) => s.overtime).reduce((a, s) => a + s.t1 - s.t0, 0);
    expect(over).toBe(20 * S);
  });

  it('획이 하나도 없으면 미분류 (OMR만 있으면 마킹)', () => {
    const t = tl([{ type: 'omr', t: 10 * S, no: 1, value: 1 }], 60 * S);
    expectCovers(t);
    expect(timeOf(t, 'marking')).toBe(5 * S);
    expect(timeOf(t, 'unclassified')).toBe(55 * S);
  });

  it('불변식: 무작위 기록에서도 구간 합 = 총 응시 시간', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let trial = 0; trial < 200; trial++) {
      const events: SessionEvent[] = [];
      let t = rnd() * 5 * S;
      const n = Math.floor(rnd() * 30);
      for (let i = 0; i < n; i++) {
        const kind = rnd();
        if (kind < 0.6) {
          const d = rnd() * 4 * S;
          events.push(stroke(rnd() < 0.7 ? 0 : 1, rnd(), rnd(), t, t + d));
          t += d;
        } else if (kind < 0.75) events.push({ type: 'omr', t, no: 1 + Math.floor(rnd() * 5), value: 1 });
        else if (kind < 0.85) events.push({ type: 'viewport', t, page: rnd() < 0.5 ? 0 : 1, y0: 0, y1: 1 });
        else events.push({ type: 'visibility', t, state: rnd() < 0.5 ? 'hidden' : 'visible' });
        t += rnd() * 200 * S;
      }
      const total = t + rnd() * 10 * S;
      const limit = rnd() < 0.5 ? total * rnd() : total * 2;
      const res = tl(events, total, limit);
      expectCovers(res);
    }
  });
});

describe('지표', () => {
  it('점수, 지문 시간 분배, 경고', () => {
    const events: SessionEvent[] = [
      stroke(0, 0.6, 0.2, 0, 2 * MIN), // 지문 S
      inQ(4, 2 * MIN, 3 * MIN),
      inQ(5, 3 * MIN, 4 * MIN),
      inQ(1, 4 * MIN, 9 * MIN), // 2점 문항에 5분 (기준 1.5분의 3배 이상)
      inQ(2, 10 * MIN, 11 * MIN),
    ];
    const t = tl(events, 12 * MIN);
    const m = computeMetrics(t, {
      subject: 'math',
      questions,
      sets,
      answerKey: { 1: 3, 2: 2, 3: 1, 4: 5, 5: 5 },
      answers: { 1: 1, 2: 2, 4: 5, 5: 5 },
      reference: defaultReferenceTimes,
      areas: [{ label: '앞', from: 1, to: 3 }, { label: '뒤', from: 4, to: 5 }],
      frontRange: { from: 1, to: 2 },
      timeLimitMs: 100 * MIN,
    });
    expect(m.summary.score).toBe(3 + 2 + 2);
    expect(m.summary.maxScore).toBe(13);
    expect(m.sets[0].ms).toBe(2 * MIN);
    expect(m.questions.find((q) => q.no === 4)!.passageMs).toBe(1 * MIN);
    expect(m.summary.lastQuestionReachT).toBe(3 * MIN);
    expect(m.summary.reviewMs).toBe(1 * MIN);
    expect(m.areas.find((a) => a.label === '뒤')!.ms).toBe(4 * MIN);
    expect(m.frontShare).toBeCloseTo(7 / 9, 5);
    expect(m.warnings.some((w) => w.kind === 'slow' && w.no === 1)).toBe(true);
    expect(m.warnings.some((w) => w.kind === 'costly' && w.no === 1)).toBe(true);
    expect(m.questions.find((q) => q.no === 3)!.correct).toBe(false); // 답을 안 쓴 문항
  });

  it('정답이 없으면 점수 없음', () => {
    const m = computeMetrics(tl([inQ(1, 0, 10 * S)], 10 * S), { subject: 'math', questions, sets, answers: { 1: 2 }, reference: defaultReferenceTimes, timeLimitMs: MIN });
    expect(m.summary.score).toBeNull();
    expect(m.questions[0].correct).toBeNull();
  });
});

describe('내 평균 (반감기 60일)', () => {
  it('3회 미만이면 없음', () => {
    expect(weightedAverage([{ ageDays: 0, value: 1 }, { ageDays: 1, value: 2 }])).toBeNull();
  });
  it('최근 기록에 더 큰 가중치', () => {
    const v = weightedAverage([{ ageDays: 0, value: 100 }, { ageDays: 60, value: 0 }, { ageDays: 60, value: 0 }])!;
    expect(v).toBeCloseTo(50, 6); // 1 : 0.5 : 0.5
  });
});

describe('방문 세부', () => {
  it('같은 문항 중간의 OMR 마킹은 방문을 끊지 않는다', () => {
    const events: SessionEvent[] = [inQ(1, 0, 10 * S), { type: 'omr', t: 20 * S, no: 1, value: 3 }, inQ(1, 40 * S, 50 * S)];
    const m = computeMetrics(tl(events, 50 * S), { subject: 'math', questions, sets, answers: {}, reference: defaultReferenceTimes, timeLimitMs: MIN });
    expect(m.questions[0].visits).toBe(1);
  });
  it('긴 정지는 빈 구간 하나당 한 번 (마킹으로 쪼개져도)', () => {
    const events: SessionEvent[] = [inQ(1, 0, 10 * S), { type: 'omr', t: 60 * S, no: 1, value: 3 }, inQ(2, 300 * S, 310 * S)];
    const t = tl(events, 310 * S);
    expect(t.pauses).toHaveLength(1);
    expect(t.pauses[0]).toMatchObject({ t0: 10 * S, t1: 300 * S, target: 'q:2' });
  });
});
