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

export function parseCutText(text: string): GradeCut[] {
  const lines = text.split(/\n+/).map(cleanOcr).map((l) => l.trim()).filter(Boolean);

  // 가로표
  const rowWith = (re: RegExp) => lines.find((l) => re.test(squash(l)) && nums(l.replace(/\d\s*등급/g, '')).length >= 3);
  const rawRow = rowWith(/원점수|등급컷/);
  if (rawRow) {
    const raw = nums(rawRow);
    const std = nums(rowWith(/표준점수|표점/) ?? '');
    const pct = nums(rowWith(/백분위/) ?? '');
    return raw.slice(0, 8).map((r, i) => ({ grade: i + 1, raw: r, std: std[i], pct: pct[i] }));
  }

  // 세로표
  const out: GradeCut[] = [];
  let next = 1;
  for (const line of lines) {
    // 제목 줄(학년도·월·날짜) 건너뛰기
    if (/학년도|모의|학력|평가|\d{4}/.test(line) && !/\d\s*등급/.test(line)) continue;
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
    }
    if (!n.length || grade < 1 || grade > 8) continue;
    out.push({ grade, raw: n[0], std: n[1], pct: n[2] });
    next = grade + 1;
  }
  return out;
}

/** 원점수 컷이 등급이 내려갈수록 낮아지는지 */
export function cutsLookValid(cuts: GradeCut[]): boolean {
  if (cuts.length < 2) return false;
  for (let i = 1; i < cuts.length; i++) if (!(cuts[i].raw < cuts[i - 1].raw)) return false;
  return cuts.every((c) => c.raw >= 0 && c.raw <= 100);
}
