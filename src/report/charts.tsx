// 리포트 차트 (직접 그린 SVG, SPEC 2장). v2: 흰 종이 배경 고대비.
// 색: O/X/미채점은 상태색(+ 범례·표), 타임라인 대상 4종은 검증한 범주색(docs/DECISIONS.md).
import { useState } from 'react';
import type { QuestionStat, SetStat } from '../engine/metrics';
import type { Segment, Visit } from '../engine/timeline';
import { isQuestionKey, isSetKey, keyNo, type TargetKey } from '../engine/assign';

export const C = {
  correct: '#0aac23',
  wrong: '#dc3c3d',
  ungraded: '#7d8696',
  question: '#338ced',
  set: '#e76624',
  review: '#00a888',
  marking: '#9887ef',
  unclassified: '#5b6270',
  grid: '#e2e5eb',
  axis: '#5d6680',
  text: '#1e2a4a',
  ref: '#1e2a4a',
  avg: '#f2b600',
  cursor: '#d8402a',
  paper: '#ffffff',
};

export const fmt = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export const fmtKo = (ms: number) => {
  const s = Math.round(ms / 1000);
  const m = Math.floor(s / 60);
  return m ? `${m}분 ${s % 60}초` : `${s}초`;
};

const statusColor = (q: QuestionStat) => (q.correct === true ? C.correct : q.correct === false ? C.wrong : C.ungraded);

/** 보기 좋은 눈금 간격(분) */
function niceStep(maxMin: number, ticks = 5) {
  const raw = maxMin / ticks;
  for (const s of [0.5, 1, 2, 5, 10, 15, 20, 30]) if (raw <= s) return s;
  return 60;
}

/** 문항별 시간 막대: 실제 시간(상태색) + 지문 몫(옅게) + 기준 시간(점선) + 내 평균(◆) */
export function QuestionBars({ qs, selected, onSelect }: { qs: QuestionStat[]; selected: number | null; onSelect: (no: number) => void }) {
  const W = 1000;
  const H = 280;
  const L = 44;
  const B = 26;
  const T = 12;
  const maxMs = Math.max(60_000, ...qs.map((q) => Math.max(q.ms + q.passageMs, q.refMs, q.myAvgMs ?? 0)));
  const maxMin = maxMs / 60_000;
  const step = niceStep(maxMin);
  const top = Math.ceil(maxMin / step) * step;
  const y = (ms: number) => T + (H - T - B) * (1 - ms / 60_000 / top);
  const slot = (W - L - 4) / Math.max(1, qs.length);
  const bw = Math.max(4, Math.min(22, slot - 4));
  const ticks: number[] = [];
  for (let m = 0; m <= top + 1e-9; m += step) ticks.push(m);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="문항별 풀이 시간 막대 그래프">
      {ticks.map((m) => (
        <g key={m}>
          <line x1={L} x2={W} y1={y(m * 60_000)} y2={y(m * 60_000)} stroke={C.grid} strokeWidth={1} />
          <text x={L - 6} y={y(m * 60_000) + 4} textAnchor="end" className="tick">{m}분</text>
        </g>
      ))}
      {qs.map((q, i) => {
        const cx = L + slot * i + slot / 2;
        const x = cx - bw / 2;
        const base = y(0);
        const h1 = base - y(q.ms);
        const h2 = base - y(q.ms + q.passageMs) - h1;
        const col = statusColor(q);
        const sel = selected === q.no;
        const labelEvery = qs.length > 32 ? 5 : qs.length > 16 ? 2 : 1;
        return (
          <g key={q.no} onClick={() => onSelect(q.no)} className="bar-hit">
            <rect x={L + slot * i} y={T} width={slot} height={H - T - B + 4} fill={sel ? 'rgba(255,255,255,0.07)' : 'transparent'} />
            {h1 > 0 && <path d={roundTop(x, base - h1, bw, h1, h2 > 1 ? 0 : 4)} fill={col} />}
            {h2 > 1 && <path d={roundTop(x, base - h1 - h2, bw, h2 - (h1 > 0 ? 2 : 0), 4)} fill={col} opacity={0.45} />}
            <line x1={x - 3} x2={x + bw + 3} y1={y(q.refMs)} y2={y(q.refMs)} stroke={C.ref} strokeWidth={2} strokeDasharray="3 3" />
            {q.myAvgMs != null && <path d={`M${cx} ${y(q.myAvgMs) - 5}l5 5-5 5-5-5z`} fill={C.avg} stroke={C.text} strokeWidth={1.5} />}
            {(q.no % labelEvery === 0 || q.no === 1 || sel) && (
              <text x={cx} y={H - 8} textAnchor="middle" className={`tick ${sel ? 'sel' : ''}`}>{q.no}</text>
            )}
          </g>
        );
      })}
      <line x1={L} x2={W} y1={y(0)} y2={y(0)} stroke={C.axis} strokeWidth={1} />
    </svg>
  );
}

/** 아래쪽만 평평하고 위 모서리가 둥근 막대 */
function roundTop(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x} ${y + h}V${y + rr}Q${x} ${y} ${x + rr} ${y}H${x + w - rr}Q${x + w} ${y} ${x + w} ${y + rr}V${y + h}Z`;
}

/** 국어 지문 세트별 묶음 막대: 지문 읽기(주황) + 소속 문항 풀이(파랑), 기준(점선) */
export function SetBars({ sets, qs, passageRefMs, perQuestionRef }: { sets: SetStat[]; qs: QuestionStat[]; passageRefMs: number; perQuestionRef: (q: QuestionStat) => number }) {
  const rows = sets.map((s) => {
    const members = qs.filter((q) => q.setId === s.id);
    const qms = members.reduce((a, q) => a + q.ms, 0);
    const ref = passageRefMs + members.reduce((a, q) => a + perQuestionRef(q), 0);
    return { s, qms, ref, total: s.ms + qms };
  });
  const W = 1000;
  const RH = 30;
  const L = 86;
  const H = rows.length * RH + 24;
  const max = Math.max(60_000, ...rows.map((r) => Math.max(r.total, r.ref)));
  const x = (ms: number) => L + ((W - L - 90) * ms) / max;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="지문 세트별 시간">
      {rows.map((r, i) => {
        const yy = 6 + i * RH;
        return (
          <g key={r.s.id}>
            <text x={L - 8} y={yy + 17} textAnchor="end" className="tick">[{r.s.from}~{r.s.to}]</text>
            {r.s.ms > 0 && <rect x={x(0)} y={yy + 4} width={Math.max(0, x(r.s.ms) - x(0) - (r.qms > 0 ? 2 : 0))} height={18} rx={3} fill={C.set} />}
            {r.qms > 0 && <rect x={x(r.s.ms)} y={yy + 4} width={x(r.total) - x(r.s.ms)} height={18} rx={3} fill={C.question} />}
            <line x1={x(r.ref)} x2={x(r.ref)} y1={yy} y2={yy + 26} stroke={C.ref} strokeWidth={2} strokeDasharray="3 3" />
            <text x={x(Math.max(r.total, r.ref)) + 8} y={yy + 17} className="tick">{fmt(r.total)}</text>
          </g>
        );
      })}
    </svg>
  );
}

const targetColor = (t: TargetKey) =>
  isQuestionKey(t) ? C.question : isSetKey(t) ? C.set : t === 'marking' ? C.marking : t === 'review' ? C.review : C.unclassified;

export function targetLabel(t: TargetKey, sets: SetStat[]) {
  if (isQuestionKey(t)) return `${keyNo(t)}번`;
  if (isSetKey(t)) {
    const s = sets.find((x) => `set:${x.id}` === t);
    return s ? `지문 [${s.from}~${s.to}]` : '지문';
  }
  return t === 'marking' ? '마킹' : t === 'review' ? '검토' : '미분류';
}

/** 풀이 타임라인: 위는 시간×문항 번호 점·선, 아래는 대상별 색 띠. 제한시간 이후는 빗금. */
export function TimelineChart({
  visits,
  segments,
  sets,
  maxNo,
  minNo,
  totalMs,
  limitMs,
  cursor,
  onPick,
}: {
  visits: Visit[];
  segments: Segment[];
  sets: SetStat[];
  maxNo: number;
  minNo: number;
  totalMs: number;
  limitMs: number;
  cursor?: number | null;
  onPick?: (t: number) => void;
}) {
  const W = 1000;
  const L = 44;
  const R = 10;
  const rows = maxNo - minNo + 1;
  const RH = rows > 32 ? 7 : 9;
  const top = 10;
  const plotH = rows * RH;
  const extra = [
    { key: 'marking', label: '마킹' },
    { key: 'review', label: '검토' },
  ];
  const bandY = top + plotH + extra.length * 14 + 16;
  const bandH = 26;
  const H = bandY + bandH + 26;
  const span = Math.max(totalMs, limitMs);
  const x = (t: number) => L + ((W - L - R) * t) / span;
  const yNo = (no: number) => top + (no - minNo) * RH + RH / 2;
  const yOf = (t: TargetKey): number | null => {
    if (isQuestionKey(t)) return yNo(keyNo(t)!);
    if (isSetKey(t)) {
      const s = sets.find((x) => `set:${x.id}` === t);
      return s ? (yNo(s.from) + yNo(s.to)) / 2 : null;
    }
    const i = extra.findIndex((e) => e.key === t);
    return i >= 0 ? top + plotH + 8 + i * 14 : null;
  };
  const tickStep = niceStep(span / 60_000, 8);
  const ticks: number[] = [];
  for (let m = 0; m * 60_000 <= span + 1; m += tickStep) ticks.push(m);
  const labelStep = rows > 32 ? 5 : rows > 16 ? 5 : 1;

  const pts = visits.map((v) => ({ v, y: yOf(v.target) })).filter((p) => p.y != null) as { v: Visit; y: number }[];
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!onPick) return;
    const r = e.currentTarget.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W;
    onPick(Math.min(totalMs, Math.max(0, ((sx - L) / (W - L - R)) * span)));
  };

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="풀이 타임라인" onPointerDown={pick}>
      <defs>
        <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke={C.paper} strokeWidth="1.5" opacity="0.7" />
        </pattern>
      </defs>
      {ticks.map((m) => (
        <g key={m}>
          <line x1={x(m * 60_000)} x2={x(m * 60_000)} y1={top} y2={bandY + bandH} stroke={C.grid} strokeWidth={1} />
          <text x={x(m * 60_000)} y={H - 8} textAnchor="middle" className="tick">{m}분</text>
        </g>
      ))}
      {Array.from({ length: rows }, (_, i) => minNo + i)
        .filter((no) => no === minNo || no % labelStep === 0)
        .map((no) => (
          <text key={no} x={L - 6} y={yNo(no) + 3} textAnchor="end" className="tick small">{no}</text>
        ))}
      {extra.map((e, i) => (
        <text key={e.key} x={L - 6} y={top + plotH + 8 + i * 14 + 4} textAnchor="end" className="tick small">{e.label}</text>
      ))}
      {/* 지문 세트 범위 */}
      {sets.map((s) => (
        <rect key={s.id} x={L} y={yNo(s.from) - RH / 2} width={W - L - R} height={(s.to - s.from + 1) * RH} fill={s.from % 2 ? 'rgba(231,102,36,0.06)' : 'rgba(231,102,36,0.1)'} />
      ))}
      {/* 이동 경로 */}
      <polyline
        points={pts.flatMap((p) => [`${x(p.v.t0)},${p.y}`, `${x(p.v.t1)},${p.y}`]).join(' ')}
        fill="none"
        stroke="rgba(238,240,244,0.35)"
        strokeWidth={1}
      />
      {pts.map((p, i) => (
        <g key={i}>
          <line x1={x(p.v.t0)} x2={Math.max(x(p.v.t1), x(p.v.t0) + 1)} y1={p.y} y2={p.y} stroke={targetColor(p.v.target)} strokeWidth={isSetKey(p.v.target) ? 5 : 3} strokeLinecap="round" />
          {p.v.ms >= 3000 && <circle cx={x(p.v.t0)} cy={p.y} r={2.5} fill={targetColor(p.v.target)} />}
        </g>
      ))}
      {/* 색 띠 */}
      {segments.map((s, i) => {
        const x0 = x(s.t0);
        const w = Math.max(0, x(s.t1) - x0);
        if (w <= 0) return null;
        const bg = s.source === 'background';
        return <rect key={i} x={x0} y={bandY} width={w} height={bandH} fill={bg ? 'url(#hatch)' : targetColor(s.target)} opacity={bg ? 1 : s.pause ? 0.55 : 1} />;
      })}
      {/* 대상이 바뀌는 곳에 2px 틈 */}
      {segments.map((s, i) =>
        i > 0 && segments[i - 1].target !== s.target ? <line key={`g${i}`} x1={x(s.t0)} x2={x(s.t0)} y1={bandY} y2={bandY + bandH} stroke={C.paper} strokeWidth={2} /> : null,
      )}
      {totalMs > limitMs && (
        <>
          <rect x={x(limitMs)} y={top} width={x(totalMs) - x(limitMs)} height={bandY + bandH - top} fill="url(#hatch)" opacity={0.6} />
          <line x1={x(limitMs)} x2={x(limitMs)} y1={top} y2={bandY + bandH} stroke={C.wrong} strokeWidth={2} strokeDasharray="4 3" />
        </>
      )}
      {cursor != null && <line x1={x(cursor)} x2={x(cursor)} y1={top} y2={bandY + bandH} stroke={C.cursor} strokeWidth={2} />}
    </svg>
  );
}

export function Legend({ items }: { items: { color: string; label: string; dashed?: boolean; hatch?: boolean; diamond?: boolean; faded?: boolean }[] }) {
  return (
    <div className="legend">
      {items.map((it) => (
        <span key={it.label}>
          {it.dashed ? (
            <i className="lg-dash" />
          ) : it.diamond ? (
            <i className="lg-diamond" />
          ) : (
            <i className="lg-swatch" style={{ background: it.hatch ? 'repeating-linear-gradient(45deg,#8a8f99 0 2px,transparent 2px 5px)' : it.color, opacity: it.faded ? 0.45 : 1 }} />
          )}
          {it.label}
        </span>
      ))}
    </div>
  );
}

/** 회차 비교: 구간별 문항당 평균 시간, 지난 회차(회색) vs 이번(파랑) */
export function CompareChart({ groups }: { groups: { label: string; prev: number | null; cur: number }[] }) {
  const W = 1000;
  const RH = 40;
  const L = 96;
  const H = groups.length * RH + 10;
  const max = Math.max(30_000, ...groups.map((g) => Math.max(g.cur, g.prev ?? 0)));
  const x = (ms: number) => L + ((W - L - 160) * ms) / max;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="회차 비교">
      {groups.map((g, i) => {
        const yy = 6 + i * RH;
        const d = g.prev == null ? null : g.cur - g.prev;
        return (
          <g key={g.label}>
            <text x={L - 8} y={yy + 20} textAnchor="end" className="tick">{g.label}</text>
            {g.prev != null && <rect x={x(0)} y={yy + 3} width={Math.max(0, x(g.prev) - x(0))} height={14} rx={3} fill={C.ungraded} />}
            <rect x={x(0)} y={yy + 19} width={Math.max(0, x(g.cur) - x(0))} height={14} rx={3} fill={C.question} />
            <text x={x(Math.max(g.cur, g.prev ?? 0)) + 8} y={yy + 22} className="tick">
              {fmt(g.cur)}
              {d != null && ` (${d > 0 ? '+' : d < 0 ? '−' : '±'}${fmt(Math.abs(d))})`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** 막대를 눌렀을 때 보이는 문항 정보 (호버 대신 탭) */
export function useSelection<T>() {
  return useState<T | null>(null);
}
