// 페이지 텍스트 항목과 "줄" 만들기. 좌표는 모두 페이지 기준 0~1, y는 위쪽이 0.

export interface TextItem {
  str: string;
  /** 왼쪽 */
  x: number;
  /** 글자 상자 위쪽 (기준선 - 글자 크기) */
  y: number;
  w: number;
  /** 글자 크기 (페이지 높이 대비) */
  h: number;
}

export interface PageText {
  /** 0부터 시작하는 원본 페이지 인덱스 */
  page: number;
  /** 페이지 높이 / 너비 */
  aspect: number;
  items: TextItem[];
}

export interface Line {
  text: string;
  x: number;
  y: number;
  /** 기준선 */
  base: number;
  right: number;
  h: number;
  col: number;
}

export const isBlank = (s: string) => s.trim() === '';

/** 같은 단(col) 안에서 기준선이 가까운 항목끼리 한 줄로 묶는다. */
export function buildLines(items: TextItem[], colOf: (it: TextItem) => number): Line[] {
  const byCol = new Map<number, TextItem[]>();
  for (const it of items) {
    if (isBlank(it.str)) continue;
    const c = colOf(it);
    if (!byCol.has(c)) byCol.set(c, []);
    byCol.get(c)!.push(it);
  }
  const lines: Line[] = [];
  for (const [col, list] of byCol) {
    list.sort((a, b) => a.y + a.h - (b.y + b.h) || a.x - b.x);
    let cur: TextItem[] = [];
    let curBase = -1;
    let curH = 0;
    const flush = () => {
      if (!cur.length) return;
      cur.sort((a, b) => a.x - b.x);
      let text = '';
      let prevRight = -1;
      for (const it of cur) {
        if (prevRight >= 0 && it.x - prevRight > it.h * 0.3) text += ' ';
        text += it.str;
        prevRight = it.x + it.w;
      }
      const y = Math.min(...cur.map((i) => i.y));
      lines.push({
        text: text.replace(/\s+/g, ' ').trim(),
        x: cur[0].x,
        y,
        base: curBase,
        right: Math.max(...cur.map((i) => i.x + i.w)),
        h: Math.max(...cur.map((i) => i.h)),
        col,
      });
      cur = [];
    };
    for (const it of list) {
      const base = it.y + it.h;
      // 위첨자·분수 등으로 기준선이 조금 흔들리는 것은 같은 줄로 본다.
      if (cur.length && Math.abs(base - curBase) <= Math.max(curH, it.h) * 0.45) {
        cur.push(it);
        if (it.h > curH) {
          curH = it.h;
          curBase = base;
        }
        continue;
      }
      flush();
      cur = [it];
      curBase = base;
      curH = it.h;
    }
    flush();
  }
  return lines.sort((a, b) => a.col - b.col || a.base - b.base);
}
