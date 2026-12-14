// 필기 리플레이 (SPEC 3-4-5): 문항 하나 확대 재생(1×/4×/16×), 시험 전체 스크러버.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy, PageSize } from '../pdf/pdf';
import { releaseCanvas } from '../pdf/pdf';
import type { NormRect, Question, SessionEvent } from '../db/types';
import type { InkEvent, StrokeEvent } from '../ink/types';
import { buildInkState, visibleStrokesOnPage } from '../ink/inkState';
import { drawStroke } from '../ink/render';
import { isInkEvent } from '../take/session';
import type { StrokeInfo } from '../engine/timeline';
import { PdfInkViewer } from '../pdf/PdfInkViewer';
import { InkController } from '../ink/InkController';
import { fmt } from './charts';

/** 시각 r까지의 필기 이벤트. 그리는 중이던 획은 r까지의 점만 */
export function inkEventsAt(events: InkEvent[], r: number): InkEvent[] {
  const out: InkEvent[] = [];
  for (const e of events) {
    if (e.type === 'stroke') {
      if (!e.points.length || e.points[0][3] > r) continue;
      const last = e.points[e.points.length - 1][3];
      out.push(last <= r ? e : { ...e, points: e.points.filter((p) => p[3] <= r) });
    } else if (e.t <= r) out.push(e);
  }
  return out;
}

const SPEEDS = [1, 4, 16] as const;
/** 문항 리플레이에서 획 사이 빈 시간은 최대 이만큼만 보여준다 */
const MAX_IDLE_MS = 1500;

function unionRect(rects: NormRect[]): NormRect {
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.w));
  const y1 = Math.max(...rects.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** 문항 하나: 그 영역만 확대해서, 그 문항에 귀속된 획을 시간 순으로 재생 */
export function QuestionReplay({
  doc,
  pageSizes,
  question,
  events,
  strokes,
  onClose,
}: {
  doc: PDFDocumentProxy;
  pageSizes: PageSize[];
  question: Question;
  events: SessionEvent[];
  strokes: StrokeInfo[];
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bgRef = useRef<HTMLCanvasElement | null>(null);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(4);
  const [playing, setPlaying] = useState(true);
  const [v, setV] = useState(0);
  const [bgReady, setBgReady] = useState(false);

  const inkEvents = useMemo(() => events.filter(isInkEvent), [events]);
  const mine = useMemo(() => strokes.filter((s) => s.target === `q:${question.no}`), [strokes, question.no]);
  const ids = useMemo(() => new Set(mine.map((s) => s.id)), [mine]);
  const page = mine[0]?.page ?? question.page;
  // 영역: 문항 박스와 그 문항 획이 있는 곳을 모두 포함 (여백 계산 포함)
  const crop = useMemo(() => {
    const rects: NormRect[] = page === question.page ? [...question.rects] : [];
    for (const e of inkEvents) {
      if (e.type !== 'stroke' || !ids.has(e.id) || e.page !== page) continue;
      const xs = e.points.map((p) => p[0]);
      const ys = e.points.map((p) => p[1]);
      rects.push({ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
    }
    const u = unionRect(rects.length ? rects : [{ x: 0, y: 0, w: 1, h: 1 }]);
    const pad = 0.01;
    const x = Math.max(0, u.x - pad);
    const y = Math.max(0, u.y - pad);
    return { x, y, w: Math.min(1, u.x + u.w + pad) - x, h: Math.min(1, u.y + u.h + pad) - y };
  }, [question, inkEvents, ids, page]);

  // 실제 시각 ↔ 재생 시각: 획 사이 빈 시간을 줄인다
  const plan = useMemo(() => {
    const segs: { r0: number; r1: number; v0: number }[] = [];
    let vt = 0;
    let lastR: number | null = null;
    for (const s of mine) {
      if (lastR != null) vt += Math.min(MAX_IDLE_MS, Math.max(0, s.t0 - lastR));
      segs.push({ r0: s.t0, r1: s.t1, v0: vt });
      vt += s.t1 - s.t0;
      lastR = s.t1;
    }
    return { segs, total: vt };
  }, [mine]);
  const realAt = (vt: number) => {
    let r = plan.segs[0]?.r0 ?? 0;
    for (const s of plan.segs) {
      if (vt < s.v0) return r;
      r = Math.min(s.r1, s.r0 + (vt - s.v0));
    }
    return r;
  };

  const box = useMemo(() => {
    const ps = pageSizes[page];
    const maxW = Math.min(window.innerWidth - 48, 980);
    const maxH = window.innerHeight - 200;
    const aspect = (crop.h * ps.h) / (crop.w * ps.w);
    let w = maxW;
    let h = w * aspect;
    if (h > maxH) {
      h = maxH;
      w = h / aspect;
    }
    return { w: Math.round(w), h: Math.round(h), pageW: w / crop.w, pageH: h / crop.h };
  }, [crop, page, pageSizes]);

  // PDF의 그 영역만 렌더링 (전체 페이지를 크게 그리지 않는다)
  useEffect(() => {
    let cancelled = false;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = document.createElement('canvas');
    let task: { cancel: () => void } | null = null;
    (async () => {
      const p = await doc.getPage(page + 1);
      const base = p.getViewport({ scale: 1 });
      const scale = (box.pageW * dpr) / base.width;
      const vp = p.getViewport({ scale, offsetX: -crop.x * base.width * scale, offsetY: -crop.y * base.height * scale });
      c.width = Math.round(box.w * dpr);
      c.height = Math.round(box.h * dpr);
      const t = p.render({ canvas: c, viewport: vp });
      task = t;
      await t.promise;
      if (cancelled) return;
      bgRef.current = c;
      setBgReady(true);
    })().catch(() => {});
    return () => {
      cancelled = true;
      task?.cancel();
      releaseCanvas(c);
    };
  }, [doc, page, crop, box]);

  // 재생
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) * speed;
      last = now;
      setV((x) => {
        const nx = Math.min(plan.total, x + dt);
        if (nx >= plan.total) setPlaying(false);
        return nx;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, plan.total]);

  // 그리기
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(box.w * dpr)) {
      c.width = Math.round(box.w * dpr);
      c.height = Math.round(box.h * dpr);
    }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    if (bgRef.current) ctx.drawImage(bgRef.current, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const r = realAt(v);
    const state = buildInkState(inkEventsAt(inkEvents, r));
    const ox = -crop.x * box.pageW;
    const oy = -crop.y * box.pageH;
    const visible = visibleStrokesOnPage(state, page).filter((s) => ids.has(s.id)) as StrokeEvent[];
    for (const s of visible) if (s.tool === 'highlighter') drawStroke(ctx, s.tool, s.color, s.points, box.pageW, box.pageH, ox, oy, true, s.size);
    for (const s of visible) if (s.tool === 'pen') drawStroke(ctx, s.tool, s.color, s.points, box.pageW, box.pageH, ox, oy, true, s.size);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, bgReady, box, crop, inkEvents, ids, page]);

  useEffect(() => {
    const c = canvasRef.current;
    return () => releaseCanvas(c);
  }, []);

  const r = realAt(v);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="replay" onClick={(e) => e.stopPropagation()}>
        <div className="replay-head">
          <strong>{question.no}번 필기 리플레이</strong>
          <span className="muted small">
            {mine.length ? `획 ${mine.length}개 · 실제 ${fmt(r)} 시점 (긴 멈춤은 ${MAX_IDLE_MS / 1000}초로 줄임)` : '이 문항에 귀속된 필기가 없습니다'}
          </span>
          <button className="bar-btn" onClick={onClose} aria-label="닫기">✕</button>
        </div>
        <canvas ref={canvasRef} style={{ width: box.w, height: box.h }} className="replay-canvas" />
        <div className="replay-controls">
          <button className="bar-btn" onClick={() => { if (v >= plan.total) setV(0); setPlaying((p) => !p); }}>{playing ? '❚❚ 멈춤' : '▶ 재생'}</button>
          <input type="range" min={0} max={Math.max(1, plan.total)} step={50} value={v} onChange={(e) => { setPlaying(false); setV(Number(e.target.value)); }} aria-label="재생 위치" />
          <div className="seg">
            {SPEEDS.map((s) => (
              <button key={s} className={speed === s ? 'active' : ''} onClick={() => setSpeed(s)}>{s}×</button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const FULL_SPEEDS = [1, 4, 16, 64] as const;

/** 시험 전체 리플레이: 시험지 위에 시각 t까지의 필기. 스크러버로 이동 */
export function FullReplay({
  doc,
  pageSizes,
  pages,
  events,
  totalMs,
  t,
  onT,
  label,
}: {
  doc: PDFDocumentProxy;
  pageSizes: PageSize[];
  pages: number[];
  events: SessionEvent[];
  totalMs: number;
  t: number;
  onT: (t: number) => void;
  label: string;
}) {
  const [ink] = useState(() => new InkController(0));
  const inkEvents = useMemo(() => events.filter(isInkEvent), [events]);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof FULL_SPEEDS)[number]>(16);
  const tRef = useRef(t);
  tRef.current = t;

  // t가 바뀌면 그 시점 필기로 (너무 자주 다시 그리지 않게 프레임당 한 번)
  useEffect(() => {
    const id = requestAnimationFrame(() => ink.load(inkEventsAt(inkEvents, t)));
    return () => cancelAnimationFrame(id);
  }, [t, ink, inkEvents]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const nt = Math.min(totalMs, tRef.current + (now - last) * speed);
      last = now;
      onT(nt);
      if (nt >= totalMs) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, totalMs, onT]);

  // 지금 쓰고 있는(또는 마지막으로 쓴) 획을 따라간다. y는 0.05 단위로 묶어 너무 자주 스크롤하지 않게.
  const focus = useMemo(() => {
    let last: StrokeEvent | null = null;
    for (const e of inkEvents) if (e.type === 'stroke' && e.points.length && e.points[0][3] <= t && (!last || e.points[0][3] >= last.points[0][3])) last = e;
    if (!last) return null;
    return { page: last.page, y: Math.round(last.points[0][1] * 20) / 20 };
  }, [inkEvents, t]);
  const focusKey = focus ? `${focus.page}:${focus.y}` : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableFocus = useMemo(() => focus, [focusKey]);

  return (
    <div className="full-replay">
      <div className="replay-controls">
        <button className="bar-btn" onClick={() => { if (t >= totalMs) onT(0); setPlaying((p) => !p); }}>{playing ? '❚❚' : '▶'}</button>
        <span className="replay-time">{fmt(t)} / {fmt(totalMs)}</span>
        <input type="range" min={0} max={Math.max(1, totalMs)} step={500} value={t} onChange={(e) => { setPlaying(false); onT(Number(e.target.value)); }} aria-label="시험 전체 재생 위치" />
        <div className="seg">
          {FULL_SPEEDS.map((s) => (
            <button key={s} className={speed === s ? 'active' : ''} onClick={() => setSpeed(s)}>{s}×</button>
          ))}
        </div>
      </div>
      <div className="muted small replay-now">지금: {label}</div>
      <div className="full-replay-viewer">
        <PdfInkViewer doc={doc} pageSizes={pageSizes} pages={pages} ink={ink} readOnly zoom={1} focus={stableFocus} />
      </div>
    </div>
  );
}
