// 정답·해설 PDF 첫 쪽의 정답표 읽기.
// 예(2026 9월 고1 통합사회 해설): "통합사회 정답 / 1 ④ 2 ② 3 ② 4 ④ 5 ④ / 6 ⑤ …"
// 표가 다른 단의 글과 같은 줄에 섞여 있어도, "번호 → 답" 쌍이 1번부터 차례로 이어지는 것만 받는다.
import { buildLines, type PageText } from '../../engine/text';
import type { QuestionType } from '../../config/subjects';

const CIRCLED = '①②③④⑤';

export interface AnswerTableOptions {
  /** 공통(또는 전체) 문항 번호 범위 */
  from: number;
  to: number;
  typeOf: (no: number) => QuestionType;
  /** 선택과목 구간과 그 표 제목 (예: 확률과 통계 23~30) */
  elective?: { label: string; from: number; to: number };
}

interface Tok {
  s: string;
  line: number;
}

function tokens(pages: PageText[]): { toks: Tok[]; lines: string[] } {
  const toks: Tok[] = [];
  const lines: string[] = [];
  for (const p of pages) {
    for (const ln of buildLines(p.items, () => 0)) {
      const li = lines.length;
      lines.push(ln.text);
      const spaced = ln.text.replace(/([①②③④⑤])/g, ' $1 ');
      for (const s of spaced.split(/\s+/)) if (s) toks.push({ s, line: li });
    }
  }
  return { toks, lines };
}

function answerValue(s: string, type: QuestionType): number | null {
  const c = CIRCLED.indexOf(s);
  if (c >= 0) return type === 'choice' ? c + 1 : null;
  if (type === 'choice') return /^[1-5]$/.test(s) ? Number(s) : null;
  return /^\d{1,3}$/.test(s) ? Number(s) : null;
}

/** start부터 from..to 번호·답 쌍을 차례로 찾는다. 다 찾지 못하면 null */
function seq(toks: Tok[], start: number, from: number, to: number, typeOf: (no: number) => QuestionType) {
  const out: Record<number, number> = {};
  let expected = from;
  let lastHit = start;
  for (let i = start; i < toks.length - 1 && expected <= to; i++) {
    if (toks[i].s === String(expected)) {
      const v = answerValue(toks[i + 1].s, typeOf(expected));
      if (v != null) {
        out[expected] = v;
        expected++;
        i++;
        lastHit = i;
        continue;
      }
    }
    // 표가 끝났는데 계속 헤매지 않도록: 마지막으로 찾은 뒤 너무 멀어지면 포기
    if (expected > from && i - lastHit > 400) return null;
  }
  return expected > to ? { answers: out, end: lastHit + 1 } : null;
}

const compact = (s: string) => s.replace(/\s+/g, '');

/** 시작 후보마다 끝까지 이어 보고, 가장 촘촘하게(짧은 구간에) 이어진 것을 고른다. 본문 속 "1 ②" 같은 잡음을 피한다. */
function bestSeq(toks: Tok[], minStart: number, from: number, to: number, typeOf: (no: number) => QuestionType) {
  let best: { answers: Record<number, number>; end: number; span: number } | null = null;
  for (let i = minStart; i < toks.length - 1; i++) {
    if (toks[i].s !== String(from) || answerValue(toks[i + 1].s, typeOf(from)) == null) continue;
    const r = seq(toks, i, from, to, typeOf);
    if (r && (!best || r.end - i < best.span)) best = { ...r, span: r.end - i };
  }
  return best;
}

export function parseAnswerTable(pages: PageText[], opt: AnswerTableOptions): Record<number, number> | null {
  const { toks, lines } = tokens(pages);
  const common = bestSeq(toks, 0, opt.from, opt.to, opt.typeOf);
  if (!common) return null;
  if (!opt.elective) return common.answers;
  const label = compact(opt.elective.label);
  const li = lines.findIndex((l, i) => i >= toks[Math.min(common.end, toks.length - 1)].line && compact(l).includes(label));
  if (li < 0) return common.answers;
  const start = toks.findIndex((t) => t.line === li);
  // 제목 바로 뒤의 표만 본다 (다음 선택과목 표로 넘어가지 않게)
  const el = seq(toks, start, opt.elective.from, opt.elective.to, opt.typeOf);
  return el ? { ...common.answers, ...el.answers } : common.answers;
}
