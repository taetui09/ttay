// SPEC 4-1 문항 영역 자동 인식. UI와 분리된 순수 함수.
import type { NormRect, PassageSet, Question } from '../db/types';
import type { Points, SubjectDef } from '../config/subjects';
import { buildLines, isBlank, type Line, type PageText, type TextItem } from './text';

export interface DetectOptions {
  subject: SubjectDef;
  /** 응시할 선택과목 id. 없으면 선택과목 페이지를 거르지 않는다. */
  elective?: string;
  /** OCR 결과면 번호 뒤 마침표가 쉼표로 읽힌 경우("3,")도 받아 준다. */
  ocr?: boolean;
}

export interface PageLayout {
  page: number;
  /** 본문 시작·끝 (머리말·꼬리말 제외) */
  top: number;
  bottom: number;
  /** 단 경계 x */
  split: number;
  /** 단별 왼쪽·오른쪽 끝 [왼쪽 단, 오른쪽 단] */
  cols: [{ left: number; right: number }, { left: number; right: number }];
  /** 이 페이지가 속한 선택과목 id (공통이면 null) */
  elective: string | null;
}

export interface DetectResult {
  questions: Question[];
  sets: PassageSet[];
  /** 1~N 중 찾지 못한 번호 */
  missing: number[];
  /** 응시 화면에 보여줄 원본 페이지 인덱스 */
  pages: number[];
  /** PDF에서 발견한 선택과목 id */
  electivesFound: string[];
  layouts: PageLayout[];
}

// ---- 상수 (SPEC 4-1) ----
const HEADER_FRAC = 0.08;
const FOOTER_FRAC = 0.05;
const LEFT_TOL = 0.03;
/** 단 왼쪽 끝을 정할 때 문항 번호 줄을 인정하는 거리 (지도·표가 많은 단) */
const NUM_LEFT_TOL = 0.12;
/** 큰 제목 글자 크기 (페이지 높이 대비, A4 기준 약 20pt) */
const TITLE_H = 0.016;
const MARGIN_ABOVE = 0.008;
const NUM_RE = /^(\d{1,2})\.(?:\s|$)/;
const NUM_RE_OCR = /^(\d{1,2})[.,·](?:\s|$)/;
const SET_RE = /^\[\s*(\d+)\s*[～~∼\-–]\s*(\d+)\s*\]/;
const POINTS_RE = /\[\s*(1\.5|2\.5|[234])\s*점\s*\]/;
/** 학교 기출: [3.5점], (4.2점) 등 아무 배점 */
const FREE_POINTS_RE = /[[(［（]\s*(\d{1,2}(?:\.\d{1,2})?)\s*점\s*[\])］）]/;

/**
 * 머리말 제목인가: 큰 글자이면서 한글이 2자 이상("수학 영역", "제 2 교시", "(기하)")이거나 큰 쪽 번호.
 * 큰 수식 기호(괄호, Σ)나 OCR 잡음("53x]", 수식 옆에서 상자가 부푼 "의")은 제외한다.
 */
const isTitle = (it: TextItem) =>
  (it.h >= TITLE_H && (it.str.match(/[가-힣]/g)?.length ?? 0) >= 2) || (/^\s*\d{1,2}\s*$/.test(it.str) && it.h >= PAGE_NO_H);
const PAGE_NO_H = 0.022;
const compact = (s: string) => s.replace(/\s+/g, '');

// ---------- 페이지 구조 ----------

function headerBottom(items: TextItem[]): number {
  let b = HEADER_FRAC;
  for (const it of items) {
    if (it.y >= 0.25 || !isTitle(it)) continue;
    b = Math.max(b, it.y + it.h);
  }
  // 제목 글자 상자 바로 아래에 붙은 첫 문항 번호(고1 학평 둘째 쪽부터)를 잘라 먹지 않도록 여유를 작게 둔다.
  return b + 0.003;
}

function footerTop(items: TextItem[]): number {
  let t = 1 - FOOTER_FRAC;
  for (const it of items) {
    if (isBlank(it.str) || it.y < 0.85) continue;
    const cx = it.x + it.w / 2;
    // 쪽 번호(가운데의 "1", "20")와 저작권 문구
    if ((/^\d{1,2}$/.test(it.str.trim()) && cx > 0.35 && cx < 0.65) || /저작권/.test(it.str)) {
      t = Math.min(t, it.y - 0.006);
    }
  }
  return t;
}

/** 본문 텍스트가 덮지 않는 세로 띠 중 가운데에 가장 가까운 것을 단 경계로 본다. */
function findSplit(body: TextItem[]): number {
  const BINS = 400;
  const cover = new Uint16Array(BINS);
  for (const it of body) {
    if (it.w <= 0 || it.w > 0.6) continue;
    const a = Math.max(0, Math.floor(it.x * BINS));
    const b = Math.min(BINS - 1, Math.floor((it.x + it.w) * BINS));
    for (let i = a; i <= b; i++) cover[i]++;
  }
  let best: { c: number; d: number } | null = null;
  let i = Math.floor(0.3 * BINS);
  const end = Math.floor(0.7 * BINS);
  while (i < end) {
    if (cover[i] !== 0) {
      i++;
      continue;
    }
    let j = i;
    while (j < end && cover[j] === 0) j++;
    if (j - i >= 2) {
      const c = (i + j) / 2 / BINS;
      const d = Math.abs(c - 0.5);
      if (!best || d < best.d) best = { c, d };
    }
    i = j;
  }
  return best ? best.c : 0.5;
}

function electiveOfPage(items: TextItem[], subject: SubjectDef): string | null {
  for (const it of items) {
    if (it.h < TITLE_H || it.y > 0.25) continue;
    const s = compact(it.str);
    for (const e of subject.electives) if (s.includes(compact(e.label))) return e.id;
  }
  return null;
}

export function analyzeLayout(pages: PageText[], subject: SubjectDef): PageLayout[] {
  let current: string | null = null;
  return pages.map((p) => {
    const top = headerBottom(p.items);
    const bottom = footerTop(p.items);
    const body = p.items.filter((it) => !isBlank(it.str) && it.y >= top && it.y + it.h <= bottom);
    const split = findSplit(body);
    const lines = buildLines(body, (it) => (it.x < split ? 0 : 1));
    // 단의 왼쪽 끝 = 줄 시작 위치 중 가장 흔한 값 (맨 왼쪽 값은 OCR 잡음 하나에 흔들린다)
    const edge = (col: number, dl: number, dr: number) => {
      const ls = lines.filter((l) => l.col === col && l.text.length >= 2);
      if (!ls.length) return { left: dl, right: dr };
      const bins = new Map<number, number>();
      for (const l of ls) {
        const b = Math.round(l.x / 0.004);
        bins.set(b, (bins.get(b) ?? 0) + 1);
      }
      let mode = ls[0].x;
      let best = 0;
      for (const [b, n] of bins) if (n > best || (n === best && b * 0.004 < mode)) [mode, best] = [b * 0.004, n];
      // 가장 흔한 시작점보다 조금 더 왼쪽에서 시작하는 줄(문항 번호 등)까지 포함.
      // 지도·표가 많은 단은 흔한 시작점이 안쪽으로 밀리므로, 문항 번호 줄은 더 멀리(NUM_LEFT_TOL)까지 본다.
      const near = ls
        .filter((l) => l.x >= mode - LEFT_TOL || (l.x >= mode - NUM_LEFT_TOL && NUM_RE_OCR.test(l.text)))
        .map((l) => l.x);
      const right = ls.map((l) => l.right).sort((a, b) => a - b);
      return { left: Math.min(...near), right: right[Math.floor(right.length * 0.95)] };
    };
    // 선택과목은 시험지 뒤쪽에 이어서 나오므로, 제목이 없는 페이지는 앞 페이지를 따른다.
    const e = electiveOfPage(p.items, subject);
    if (e) current = e;
    return {
      page: p.page,
      top,
      bottom,
      split,
      cols: [edge(0, 0.08, split - 0.02), edge(1, split + 0.02, 0.92)],
      elective: current,
    };
  });
}

// ---------- 번호 검증: 증가하는 가장 긴 수열 ----------

/** 값이 엄격히 증가하는 가장 긴 부분 수열의 인덱스. 같은 길이면 번호가 촘촘한 쪽. */
export function longestIncreasing(values: number[]): number[] {
  const n = values.length;
  const len = new Array<number>(n).fill(1);
  const gap = new Array<number>(n).fill(0);
  const prev = new Array<number>(n).fill(-1);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) {
      if (values[j] >= values[i]) continue;
      const l = len[j] + 1;
      const g = gap[j] + (values[i] - values[j] - 1);
      if (l > len[i] || (l === len[i] && g < gap[i])) {
        len[i] = l;
        gap[i] = g;
        prev[i] = j;
      }
    }
  }
  let best = -1;
  for (let i = 0; i < n; i++) if (best < 0 || len[i] > len[best] || (len[i] === len[best] && gap[i] < gap[best])) best = i;
  const out: number[] = [];
  for (let i = best; i >= 0; i = prev[i]) out.push(i);
  return out.reverse();
}

// ---------- 본체 ----------

interface Anchor {
  kind: 'q' | 'set';
  no: number;
  to?: number;
  slot: number;
  y: number;
  line: Line;
}

export function detectRegions(pages: PageText[], opts: DetectOptions): DetectResult {
  const { subject } = opts;
  const N = subject.questionCount;
  const layouts = analyzeLayout(pages, subject);
  const electivesFound = [...new Set(layouts.map((l) => l.elective).filter((e): e is string => !!e))];

  // 선택하지 않은 선택과목 페이지 제외 (SPEC 4-1-9)
  const kept = layouts
    .map((l, i) => ({ l, p: pages[i] }))
    .filter(({ l }) => !(opts.elective && l.elective && l.elective !== opts.elective));

  // 단(slot) 순서: 페이지 → 왼쪽 단 → 오른쪽 단
  const slots: { layout: PageLayout; col: 0 | 1; lines: Line[] }[] = [];
  for (const { l, p } of kept) {
    const body = p.items.filter((it) => it.y >= l.top && it.y + it.h <= l.bottom);
    const lines = buildLines(body, (it) => (it.x < l.split ? 0 : 1));
    for (const col of [0, 1] as const) slots.push({ layout: l, col, lines: lines.filter((ln) => ln.col === col) });
  }

  // 후보 찾기 (SPEC 4-1-4, 4-1-7)
  const qCands: Anchor[] = [];
  const setCands: Anchor[] = [];
  slots.forEach((s, slot) => {
    const colLeft = s.layout.cols[s.col].left;
    for (const line of s.lines) {
      const m = (opts.ocr ? NUM_RE_OCR : NUM_RE).exec(line.text);
      if (m && Math.abs(line.x - colLeft) <= LEFT_TOL) {
        const no = Number(m[1]);
        if (no >= 1 && no <= N) qCands.push({ kind: 'q', no, slot, y: line.y, line });
      }
      const sm = SET_RE.exec(line.text);
      if (sm && subject.hasPassageSets) {
        const from = Number(sm[1]);
        const to = Number(sm[2]);
        if (from >= 1 && to <= N && from < to) setCands.push({ kind: 'set', no: from, to, slot, y: line.y, line });
      }
    }
  });

  const order = (a: Anchor, b: Anchor) => a.slot - b.slot || a.y - b.y;
  qCands.sort(order);
  const qs = longestIncreasing(qCands.map((c) => c.no)).map((i) => qCands[i]);
  const seenSet = new Set<number>();
  const sets = setCands.sort(order).filter((s) => (seenSet.has(s.no) ? false : (seenSet.add(s.no), true)));
  const anchors = [...qs, ...sets].sort(order);

  const rectIn = (slot: number, y0: number, y1: number): NormRect & { page: number } => {
    const s = slots[slot];
    const c = s.layout.cols[s.col];
    // 단 경계까지 넓혀서 여백 필기도 포함한다.
    const x0 = s.col === 0 ? Math.max(0, c.left - 0.02) : s.layout.split;
    const x1 = s.col === 0 ? s.layout.split : Math.min(1, c.right + 0.02);
    return { page: s.layout.page, x: x0, y: y0, w: x1 - x0, h: Math.max(0, y1 - y0) };
  };
  const startY = (a: Anchor) => Math.max(slots[a.slot].layout.top, a.y - MARGIN_ABOVE);

  const questions: Question[] = [];
  const passageSets: PassageSet[] = [];

  anchors.forEach((a, i) => {
    const next = anchors[i + 1];
    const slotBottom = slots[a.slot].layout.bottom;
    if (a.kind === 'q') {
      const y1 = next && next.slot === a.slot ? startY(next) : slotBottom;
      const r = rectIn(a.slot, startY(a), y1);
      const { page, ...rect } = r;
      const text = slots[a.slot].lines
        .filter((ln) => ln.y >= r.y - 0.001 && ln.y < y1)
        .map((ln) => ln.text)
        .join(' ');
      const pm = (subject.custom ? FREE_POINTS_RE : POINTS_RE).exec(text);
      questions.push({
        no: a.no,
        page,
        rects: [rect],
        points: (pm ? Number(pm[1]) : subject.defaultPoints) as Points,
        type: subject.questionType(a.no),
      });
    } else {
      // 지문: 대괄호 줄부터 다음 기준점(보통 세트의 첫 문항) 직전까지. 단·페이지를 넘을 수 있다.
      const rects: (NormRect & { page: number })[] = [];
      const endSlot = next ? next.slot : slots.length - 1;
      for (let s = a.slot; s <= endSlot; s++) {
        const y0 = s === a.slot ? startY(a) : slots[s].layout.top;
        const y1 = next && s === next.slot ? startY(next) : slots[s].layout.bottom;
        if (y1 - y0 > 0.002) rects.push(rectIn(s, y0, y1));
      }
      passageSets.push({ id: `set-${a.no}-${a.to}`, from: a.no, to: a.to!, rects });
    }
  });

  for (const q of questions) {
    const set = passageSets.find((s) => q.no >= s.from && q.no <= s.to);
    if (set) q.setId = set.id;
  }

  const found = new Set(questions.map((q) => q.no));
  const missing: number[] = [];
  for (let n = 1; n <= N; n++) if (!found.has(n)) missing.push(n);

  return {
    questions,
    sets: passageSets,
    missing,
    pages: kept.map(({ l }) => l.page),
    electivesFound,
    layouts,
  };
}
