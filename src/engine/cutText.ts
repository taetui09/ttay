// 등급컷 표 글자 → 등급컷. 직접 붙여넣은 글과 캡처 이미지를 OCR로 읽은 글을 모두 받는다.
// 표 모양 두 가지:
//  세로표: 한 줄에 한 등급 — "1등급 88 131 96", "1 88 131 96", "88 131 96"
//  가로표: 한 줄에 한 항목 — "원점수 88 80 71 …", "표준점수 131 125 …", "백분위 96 89 …"
import type { GradeCut } from '../db/types';

const nums = (s: string) => (s.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
const squash = (s: string) => s.replace(/\s+/g, '');

/** OCR이 자주 헷갈리는 글자를 숫자로 (숫자 사이에 있을 때만) */
function cleanOcr(line: string): string {
  return line
    .replace(/[|｜¦]/g, ' ')
    .replace(/(?<=\d)[Oo](?=\d|\b)/g, '0')
    .replace(/(?<=\b)[Il](?=\d)/g, '1')
    .replace(/[,，]/g, ' ');
}

/** 열 이름 (머리줄에서 찾는다) */
const COLS: [RegExp, 'grade' | 'raw' | 'std' | 'pct' | 'skip'][] = [
  [/작년|지난해|전년|예상/, 'skip'],
  [/원점수|등급컷|원점/, 'raw'],
  [/표준점수|표점|표준/, 'std'],
  [/백분위/, 'pct'],
  [/등급/, 'grade'],
];
/** 등급 줄이 아닌 줄 (최고점·평균 등) */
const NOT_ROW = /최고|만점|평균|표준편차|응시자|인원|오전|오후|\d:\d/;

/** 머리줄 "등급 작년컷 원점수 표준점수 백분위" → 값 열 순서 (등급 열 제외) */
function headerColumns(line: string): ('raw' | 'std' | 'pct' | 'skip')[] | null {
  const words = line.split(/\s+/).filter(Boolean);
  const cols: ('grade' | 'raw' | 'std' | 'pct' | 'skip')[] = [];
  for (const w of words) {
    const c = COLS.find(([re]) => re.test(w));
    if (c) cols.push(c[1]);
  }
  if (!cols.includes('raw') && !cols.includes('std')) return null;
  if (cols.length < 2 || nums(line).length > 1) return null;
  return cols.filter((c) => c !== 'grade') as ('raw' | 'std' | 'pct' | 'skip')[];
}

export function parseCutText(text: string): GradeCut[] {
  const lines = text.split(/\n+/).map(cleanOcr).map((l) => l.trim()).filter(Boolean);

  // 가로표
  // 줄 맨 앞이 항목 이름이고 숫자가 3개 이상(연도 같은 네 자리 숫자 없이)인 줄
  const rowWith = (re: RegExp) =>
    lines.find((l) => {
      const n = nums(l.replace(/\d\s*등급/g, ''));
      return re.test(squash(l).replace(/^[^가-힣]*/, '').slice(0, 6)) && n.length >= 3 && n.every((v) => v < 1000);
    });
  const rawRow = rowWith(/^(원점수|등급컷|원점)/);
  if (rawRow) {
    const raw = nums(rawRow);
    const std = nums(rowWith(/^(표준점수|표점)/) ?? '');
    const pct = nums(rowWith(/^백분위/) ?? '');
    return raw.slice(0, 8).map((r, i) => ({ grade: i + 1, raw: r, std: std[i], pct: pct[i] }));
  }

  // 머리줄이 있으면 그 아래 줄만, 그 열 순서로 읽는다 (작년컷 같은 열은 건너뜀)
  const hi = lines.findIndex((l) => headerColumns(l));
  const cols = hi >= 0 ? headerColumns(lines[hi])! : null;
  const body = hi >= 0 ? lines.slice(hi + 1) : lines;

  const out: GradeCut[] = [];
  let next = 1;
  for (const line of body) {
    // 제목 줄(학년도·월·날짜)·최고점·평균 줄 건너뛰기
    if (/학년도|모의|학력|평가|\d{4}/.test(line) && !/\d\s*등급/.test(line)) continue;
    if (NOT_ROW.test(line)) continue;
    let n = nums(line);
    if (!n.length) continue;
    // 머리줄 "1 2 3 4 5 6 7 8"은 건너뛴다
    if (n.length >= 4 && n.every((v, i) => v === i + 1)) continue;
    let grade = next;
    const g = /(\d)\s*등급/.exec(line);
    if (g) {
      grade = Number(g[1]);
      n = n.slice(1);
    } else if (n.length >= 2 && Number.isInteger(n[0]) && n[0] >= 1 && n[0] <= 8 && n[1] > 8) {
      // "1 88 131 96": 앞 숫자가 등급 번호
      grade = n[0];
      n = n.slice(1);
    } else if (cols && n.length > cols.length) {
      continue; // 열보다 숫자가 많은데 등급 번호가 없으면 표 줄이 아니다
    }
    if (!n.length || grade < 1 || grade > 8) continue;
    if (cols && n.length === cols.length) {
      const v = (k: 'raw' | 'std' | 'pct') => (cols.includes(k) ? n[cols.indexOf(k)] : undefined);
      const raw = v('raw');
      if (raw == null) continue;
      out.push({ grade, raw, std: v('std'), pct: v('pct') });
    } else if (cols && cols[0] === 'skip' && n.length === cols.length - 1) {
      // 앞의 작년컷 칸을 못 읽은 줄
      const c = cols.slice(1);
      const v = (k: 'raw' | 'std' | 'pct') => (c.includes(k) ? n[c.indexOf(k)] : undefined);
      out.push({ grade, raw: v('raw') ?? n[0], std: v('std'), pct: v('pct') });
    } else {
      out.push({ grade, raw: n[0], std: n[1], pct: n[2] });
    }
    next = grade + 1;
  }
  // 같은 등급이 두 번 나오면 앞의 것
  return out.filter((c, i) => out.findIndex((x) => x.grade === c.grade) === i);
}

/** 원점수 컷이 등급이 내려갈수록 낮아지는지 */
export function cutsLookValid(cuts: GradeCut[]): boolean {
  if (cuts.length < 2) return false;
  for (let i = 1; i < cuts.length; i++) if (!(cuts[i].raw < cuts[i - 1].raw)) return false;
  return cuts.every((c) => c.raw >= 0 && c.raw <= 100);
}

/** 표준점수·백분위 중 앞뒤 등급과 순서가 맞지 않는 칸 (OCR이 7을 1로 읽는 등). "3등급 백분위 17" */
export function suspiciousCells(cuts: GradeCut[]): string[] {
  const out: string[] = [];
  for (const [k, label] of [['std', '표준점수'], ['pct', '백분위']] as const) {
    for (let i = 0; i < cuts.length; i++) {
      const v = cuts[i][k];
      if (v == null) continue;
      const prev = cuts[i - 1]?.[k];
      const next = cuts[i + 1]?.[k];
      if ((prev != null && v >= prev) || (next != null && v <= next)) {
        // 앞뒤가 서로는 맞는데 이 칸만 어긋날 때만 (연속된 두 칸이 모두 걸리지 않게)
        if (prev != null && next != null && prev > next && !(v < prev && v > next)) out.push(`${cuts[i].grade}등급 ${label} ${v}`);
      }
    }
  }
  return out;
}
