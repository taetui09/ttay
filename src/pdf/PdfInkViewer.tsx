// PDF 본문 + Pencil 전용 필기. SPEC 3-3 "레이아웃", "입력 규칙", 6장 "성능".
import { showError } from '../ui/errors';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { PageSize, PDFDocumentProxy } from './pdf';
import { PageView } from './PageView';
import type { InkController } from '../ink/InkController';
import { drawStroke, strokeRadiusPx } from '../ink/render';
import { farEnough, hitTestStrokes } from '../ink/geometry';
import type { InkPoint, InkTool } from '../ink/types';

export type ToolChoice =
  | { kind: 'pen'; color: string; size: number; slot: number }
  | { kind: 'highlighter'; color: string; size: number }
  | { kind: 'eraser' };

/** 화면 너비 맞춤 기준 배율 (두 손가락으로 MIN_ZOOM~MAX_ZOOM) */
export type ZoomLevel = number;
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 3;
export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z * 100) / 100));

export interface InputStats {
  coalescedSupported: boolean;
  lastPointerType: string;
  lastPressure: number;
  /** 최근 입력→화면 반영 지연(ms) 평균 */
  avgLatencyMs: number;
  penStrokes: number;
  ignoredTouches: number;
}

interface Props {
  doc: PDFDocumentProxy;
  /** 원본 페이지 인덱스별 크기 */
  pageSizes: PageSize[];
  /** 보여줄 원본 페이지 인덱스 (없으면 전부). 선택하지 않은 선택과목 페이지를 숨길 때 쓴다. */
  pages?: number[];
  /** 없으면 필기를 받지 않는다 (예: 문항 영역 확인 화면) */
  ink?: InkController;
  tool?: ToolChoice;
  zoom: ZoomLevel;
  /** 있으면 두 손가락 벌리기·오므리기로 배율을 바꾼다 */
  onZoom?: (z: ZoomLevel) => void;
  onStats?: (s: InputStats) => void;
  /** 페이지 위에 겹쳐 그릴 요소 (문항 박스 등). 좌표는 페이지 CSS px. */
  overlay?: (page: number, w: number, h: number) => ReactNode;
  /** 필기를 보여주기만 하고 입력은 받지 않는다 (리플레이) */
  readOnly?: boolean;
  /** 스크롤이 300ms 멈출 때마다: 화면 중앙의 원본 페이지와 그 페이지에서 보이는 y 범위(0~1) */
  onViewport?: (v: { page: number; y0: number; y1: number }) => void;
  /** 뷰어 안쪽 아래에 띄울 요소 (필기 도구 바) */
  children?: ReactNode;
  /** 이 위치(원본 페이지, 0~1 y)가 화면 밖이면 보이게 스크롤한다 (리플레이 따라가기) */
  /** 이 위치로 스크롤. align 'top'이면 항상 위쪽에 맞춘다(문항 이동). key가 바뀌면 같은 위치라도 다시 이동 */
  focus?: { page: number; y: number; align?: 'top'; key?: number } | null;
}

const DEFAULT_TOOL: ToolChoice = { kind: 'pen', color: '#111111', size: 0.0032, slot: 0 };

const PAGE_GAP = 16;
const SIDE_PAD = 12;
const ERASER_RADIUS_PX = 10;

interface Drawing {
  pointerId: number;
  page: number;
  rect: DOMRect; // 시작 시점 페이지의 화면 위치 (펜은 스크롤을 막으므로 그리는 동안 고정)
  tool: InkTool;
  color: string;
  size: number;
  points: InkPoint[];
  lastX: number;
  lastY: number;
}

interface Erasing {
  pointerId: number;
  group: string;
  x: number;
  y: number;
}

export function PdfInkViewer({ doc, pageSizes, pages, ink, tool = DEFAULT_TOOL, zoom, onZoom, onStats, overlay, readOnly, onViewport, children, focus }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const [containerW, setContainerW] = useState(0);
  const [renderRange, setRenderRange] = useState<[number, number]>([0, 1]);

  // ---------- 레이아웃 ----------
  const fitW = Math.max(200, containerW - SIDE_PAD * 2);
  const layout = useMemo(() => {
    const w = Math.round(fitW * zoom);
    let y = PAGE_GAP;
    const shown = pages ?? pageSizes.map((_, i) => i);
    const list = shown.map((index) => {
      const s = pageSizes[index];
      const h = Math.round((w * s.h) / s.w);
      const top = y;
      y += h + PAGE_GAP;
      return { index, top, w, h };
    });
    return { pages: list, totalH: y, contentW: w + SIDE_PAD * 2 };
  }, [pageSizes, pages, fitW, zoom]);

  useLayoutEffect(() => {
    const el = scrollRef.current!;
    const ro = new ResizeObserver(() => setContainerW(el.clientWidth));
    ro.observe(el);
    setContainerW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // ---------- 가상화: 보이는 페이지 ± 1장 ----------
  const updateRange = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const top = el.scrollTop;
    const bottom = top + el.clientHeight;
    const ps = layout.pages;
    let first = ps.findIndex((p) => p.top + p.h >= top);
    if (first < 0) first = ps.length - 1;
    let last = first;
    while (last + 1 < ps.length && ps[last + 1].top <= bottom) last++;
    const a = Math.max(0, first - 1);
    const b = Math.min(ps.length - 1, last + 1);
    setRenderRange((r) => (r[0] === a && r[1] === b ? r : [a, b]));
  }, [layout]);

  // SPEC 3-3 viewport 이벤트: 스크롤이 멈추면(300ms) 화면 중앙의 페이지와 보이는 y 범위
  const viewportCb = useRef(onViewport);
  viewportCb.current = onViewport;
  const emitViewport = useCallback(() => {
    const el = scrollRef.current;
    const cb = viewportCb.current;
    if (!el || !cb || !layout.pages.length) return;
    const top = el.scrollTop;
    const bottom = top + el.clientHeight;
    const mid = (top + bottom) / 2;
    let best = layout.pages[0];
    let bestD = Infinity;
    for (const p of layout.pages) {
      const d = mid < p.top ? p.top - mid : mid > p.top + p.h ? mid - (p.top + p.h) : 0;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    const clamp = (v: number) => Math.min(1, Math.max(0, Math.round(v * 1000) / 1000));
    cb({ page: best.index, y0: clamp((top - best.top) / best.h), y1: clamp((bottom - best.top) / best.h) });
  }, [layout]);

  useEffect(() => {
    const el = scrollRef.current!;
    let raf = 0;
    let timer = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(updateRange);
      clearTimeout(timer);
      timer = window.setTimeout(emitViewport, 300);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    updateRange();
    timer = window.setTimeout(emitViewport, 300);
    return () => {
      el.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [updateRange, emitViewport]);

  // 확대 배율이 바뀌어도 보던 위치를 유지한다.
  // 기준점: 두 손가락 가운데(pinchAt, 스크롤 영역 안 좌표) 또는 화면 가운데
  const anchor = useRef<{ fy: number; fx: number; sx: number; sy: number } | null>(null);
  const pinchAnchor = useRef<{ fy: number; fx: number; sx: number; sy: number } | null>(null);
  const prevZoom = useRef(zoom);
  if (prevZoom.current !== zoom && scrollRef.current) {
    const el = scrollRef.current;
    anchor.current = pinchAnchor.current ?? {
      fy: (el.scrollTop + el.clientHeight / 2) / Math.max(1, el.scrollHeight),
      fx: (el.scrollLeft + el.clientWidth / 2) / Math.max(1, el.scrollWidth),
      sx: el.clientWidth / 2,
      sy: el.clientHeight / 2,
    };
    pinchAnchor.current = null;
    prevZoom.current = zoom;
  }
  useLayoutEffect(() => {
    const el = scrollRef.current!;
    if (anchor.current) {
      el.scrollTop = anchor.current.fy * el.scrollHeight - anchor.current.sy;
      el.scrollLeft = anchor.current.fx * el.scrollWidth - anchor.current.sx;
      anchor.current = null;
    }
    updateRange();
  }, [layout, updateRange]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!focus || !el) return;
    const p = layout.pages.find((x) => x.index === focus.page);
    if (!p) return;
    const yy = p.top + focus.y * p.h;
    if (focus.align === 'top') el.scrollTo({ top: Math.max(0, yy - 16) });
    else if (yy < el.scrollTop + 40 || yy > el.scrollTop + el.clientHeight - 40) el.scrollTo({ top: yy - el.clientHeight / 2 });
  }, [focus?.page, focus?.y, focus?.key, layout]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- 라이브 캔버스 (그리는 중인 획) ----------
  useLayoutEffect(() => {
    const wrap = wrapRef.current!;
    const c = liveRef.current!;
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = Math.floor(wrap.clientWidth * dpr);
      c.height = Math.floor(wrap.clientHeight * dpr);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();
    return () => ro.disconnect();
  }, []);

  // ---------- 입력 처리 ----------
  // 최신 props를 이벤트 핸들러에서 읽기 위한 ref (핸들러를 매번 다시 달지 않는다)
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const statsCb = useRef(onStats);
  statsCb.current = onStats;

  useEffect(() => {
    if (!ink || readOnly) return;
    const scroller = scrollRef.current!;
    const live = liveRef.current!;
    const lctx = live.getContext('2d');
    if (!lctx) {
      // iPad Safari는 캔버스 메모리 한도를 넘으면 null을 돌려준다.
      showError('필기 캔버스를 만들 수 없습니다 (메모리 부족). 앱을 완전히 닫았다가 다시 여세요.');
      return;
    }
    const wrap = wrapRef.current!;

    let drawing: Drawing | null = null;
    let erasing: Erasing | null = null;
    let penDown = false;
    let raf = 0;
    let pendingTs: number[] = [];

    const stats: InputStats = {
      coalescedSupported: typeof PointerEvent !== 'undefined' && 'getCoalescedEvents' in PointerEvent.prototype,
      lastPointerType: '-',
      lastPressure: 0,
      avgLatencyMs: 0,
      penStrokes: 0,
      ignoredTouches: 0,
    };
    let statsTimer = 0;
    const pushStats = () => {
      if (statsTimer) return;
      statsTimer = window.setTimeout(() => {
        statsTimer = 0;
        statsCb.current?.({ ...stats });
      }, 150);
    };
    pushStats();

    const pageAt = (clientX: number, clientY: number): { page: number; rect: DOMRect } | null => {
      const els = scroller.querySelectorAll<HTMLElement>('[data-page]');
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
          return { page: Number(el.dataset.page), rect: r };
        }
      }
      return null;
    };

    const paintLive = () => {
      raf = 0;
      const now = performance.now();
      if (pendingTs.length) {
        // 입력 이벤트 시각 → 실제로 그린 시각
        const lat = pendingTs.reduce((a, t) => a + (now - t), 0) / pendingTs.length;
        stats.avgLatencyMs = stats.avgLatencyMs ? stats.avgLatencyMs * 0.9 + lat * 0.1 : lat;
        pendingTs = [];
        pushStats();
      }
      const dpr = live.width / Math.max(1, wrap.clientWidth);
      lctx.setTransform(1, 0, 0, 1, 0, 0);
      lctx.clearRect(0, 0, live.width, live.height);
      const wr = wrap.getBoundingClientRect();
      lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (drawing) {
        const r = drawing.rect;
        drawStroke(lctx, drawing.tool, drawing.color, drawing.points, r.width, r.height, r.left - wr.left, r.top - wr.top, false, drawing.size);
      } else if (erasing) {
        lctx.beginPath();
        lctx.arc(erasing.x - wr.left, erasing.y - wr.top, ERASER_RADIUS_PX, 0, Math.PI * 2);
        lctx.strokeStyle = 'rgba(0,0,0,0.45)';
        lctx.lineWidth = 1.5;
        lctx.stroke();
      }
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(paintLive);
    };

    const eraseAt = (clientX: number, clientY: number) => {
      if (!erasing) return;
      erasing.x = clientX;
      erasing.y = clientY;
      const hit = pageAt(clientX, clientY);
      if (hit) {
        const { page, rect } = hit;
        const ids = hitTestStrokes(
          ink.strokesOnPage(page),
          clientX - rect.left,
          clientY - rect.top,
          rect.width,
          rect.height,
          ERASER_RADIUS_PX,
          (s) => strokeRadiusPx(s.tool, rect.width, s.size),
        );
        const group = erasing.group;
        for (const id of ids) ink.dispatch({ type: 'erase', t: ink.rel(), strokeId: id, group });
      }
      schedule();
    };

    const addPoint = (e: PointerEvent, d: Drawing) => {
      if (!farEnough(e.clientX, e.clientY, d.lastX, d.lastY)) return;
      d.lastX = e.clientX;
      d.lastY = e.clientY;
      d.points.push([
        round5((e.clientX - d.rect.left) / d.rect.width),
        round5((e.clientY - d.rect.top) / d.rect.height),
        Math.round((e.pressure || 0.5) * 1000) / 1000,
        ink.rel(e.timeStamp),
      ]);
      pendingTs.push(e.timeStamp);
    };

    const onPointerDown = (e: PointerEvent) => {
      stats.lastPointerType = e.pointerType;
      pushStats();
      if (e.pointerType !== 'pen') return; // 손가락·마우스는 스크롤 전용
      if (drawing || erasing) return;
      e.preventDefault();
      penDown = true;
      try {
        scroller.setPointerCapture(e.pointerId);
      } catch {
        /* 캡처 실패해도 그리기는 계속 */
      }
      const t = toolRef.current;
      if (t.kind === 'eraser') {
        erasing = { pointerId: e.pointerId, group: crypto.randomUUID(), x: e.clientX, y: e.clientY };
        eraseAt(e.clientX, e.clientY);
        return;
      }
      const hit = pageAt(e.clientX, e.clientY);
      if (!hit) return; // 페이지 사이 여백
      drawing = {
        pointerId: e.pointerId,
        page: hit.page,
        rect: hit.rect,
        tool: t.kind === 'highlighter' ? 'highlighter' : 'pen',
        color: t.color,
        size: t.size,
        points: [],
        lastX: -1e9,
        lastY: -1e9,
      };
      addPoint(e, drawing);
      schedule();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'pen') return;
      if (drawing && e.pointerId === drawing.pointerId) {
        e.preventDefault();
        stats.lastPressure = e.pressure;
        const list = stats.coalescedSupported ? e.getCoalescedEvents() : [];
        if (list.length) for (const ce of list) addPoint(ce, drawing);
        else addPoint(e, drawing);
        schedule();
      } else if (erasing && e.pointerId === erasing.pointerId) {
        e.preventDefault();
        eraseAt(e.clientX, e.clientY);
      }
      // 그 외(Pencil 호버 등)는 무시
    };

    const finish = (e: PointerEvent, commit: boolean) => {
      if (drawing && e.pointerId === drawing.pointerId) {
        const d = drawing;
        drawing = null;
        if (commit && e.type === 'pointerup') addPoint(e, d);
        if (commit && d.points.length > 0) {
          ink.dispatch({ type: 'stroke', id: crypto.randomUUID(), page: d.page, tool: d.tool, color: d.color, size: d.size, points: d.points });
          stats.penStrokes++;
          pushStats();
        }
        schedule(); // 라이브 캔버스 비우기
      } else if (erasing && e.pointerId === erasing.pointerId) {
        erasing = null;
        schedule();
      }
      penDown = false;
    };
    const onPointerUp = (e: PointerEvent) => finish(e, true);
    // iOS가 펜 입력을 취소해도 그때까지 그린 획은 살린다.
    const onPointerCancel = (e: PointerEvent) => finish(e, true);

    // 펜이면 스크롤을 막고, 손가락은 막지 않는다 (SPEC 3-3 입력 규칙).
    // 펜이 닿아 있는 동안에는 손바닥이 끌려도 스크롤되지 않게 한다.
    const onTouch = (e: TouchEvent) => {
      let stylus = false;
      for (const t of Array.from(e.changedTouches)) if (t.touchType === 'stylus') stylus = true;
      if (stylus || penDown) {
        if (e.cancelable) e.preventDefault();
        if (!stylus) {
          stats.ignoredTouches++;
          pushStats();
        }
      }
    };

    scroller.addEventListener('pointerdown', onPointerDown);
    scroller.addEventListener('pointermove', onPointerMove);
    scroller.addEventListener('pointerup', onPointerUp);
    scroller.addEventListener('pointercancel', onPointerCancel);
    scroller.addEventListener('touchstart', onTouch, { passive: false });
    scroller.addEventListener('touchmove', onTouch, { passive: false });
    return () => {
      scroller.removeEventListener('pointerdown', onPointerDown);
      scroller.removeEventListener('pointermove', onPointerMove);
      scroller.removeEventListener('pointerup', onPointerUp);
      scroller.removeEventListener('pointercancel', onPointerCancel);
      scroller.removeEventListener('touchstart', onTouch);
      scroller.removeEventListener('touchmove', onTouch);
      cancelAnimationFrame(raf);
      clearTimeout(statsTimer);
    };
  }, [ink, readOnly]);

  // ---------- 두 손가락 확대·축소 ----------
  // 움직이는 동안은 CSS로만 늘리고, 손을 떼면 그 배율로 다시 그린다 (매 프레임 PDF를 다시 그리지 않음).
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const onZoomRef = useRef(onZoom);
  onZoomRef.current = onZoom;
  const zoomable = !!onZoom;
  useEffect(() => {
    if (!zoomable) return;
    const el = scrollRef.current!;
    const content = el.firstElementChild as HTMLElement;
    // ox·oy: 시작 때 두 손가락 가운데 아래의 내용 좌표, sx·sy: 시작 때 화면 위치, mx·my: 지금 화면 위치
    let g: { d0: number; z0: number; ox: number; oy: number; sx: number; sy: number; mx: number; my: number; z: number } | null = null;
    const fingers = (e: TouchEvent) => Array.from(e.touches).filter((t) => t.touchType !== 'stylus');
    const geo = (ts: Touch[]) => {
      const r = el.getBoundingClientRect();
      return {
        d: Math.hypot(ts[0].clientX - ts[1].clientX, ts[0].clientY - ts[1].clientY),
        x: (ts[0].clientX + ts[1].clientX) / 2 - r.left,
        y: (ts[0].clientY + ts[1].clientY) / 2 - r.top,
      };
    };
    const start = (e: TouchEvent) => {
      const ts = fingers(e);
      if (ts.length !== 2 || ts.length !== e.touches.length) return;
      const m = geo(ts);
      const z = zoomRef.current;
      g = { d0: Math.max(10, m.d), z0: z, ox: el.scrollLeft + m.x, oy: el.scrollTop + m.y, sx: m.x, sy: m.y, mx: m.x, my: m.y, z };
      content.style.transformOrigin = `${g.ox}px ${g.oy}px`;
      content.style.willChange = 'transform';
    };
    const move = (e: TouchEvent) => {
      if (!g) return;
      const ts = fingers(e);
      if (ts.length < 2) return;
      if (e.cancelable) e.preventDefault();
      const m = geo(ts);
      g.z = clampZoom((g.z0 * m.d) / g.d0);
      g.mx = m.x;
      g.my = m.y;
      content.style.transform = `translate(${m.x - g.sx}px, ${m.y - g.sy}px) scale(${g.z / g.z0})`;
    };
    const end = (e: TouchEvent) => {
      if (!g || fingers(e).length >= 2) return;
      const cur = g;
      g = null;
      content.style.transform = '';
      content.style.transformOrigin = '';
      content.style.willChange = '';
      if (cur.z === cur.z0) return;
      pinchAnchor.current = { fx: cur.ox / Math.max(1, el.scrollWidth), fy: cur.oy / Math.max(1, el.scrollHeight), sx: cur.mx, sy: cur.my };
      onZoomRef.current?.(cur.z);
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, [zoomable]);

  const [a, b] = renderRange;
  return (
    <div ref={wrapRef} className="viewer">
      <div ref={scrollRef} className="viewer-scroll">
        <div className="viewer-content" style={{ height: layout.totalH, width: Math.max(layout.contentW, containerW) }}>
          {layout.pages.map((p, i) => (
            <div
              key={p.index}
              data-page={p.index}
              className="page"
              style={{ top: p.top, width: p.w, height: p.h, left: Math.max(SIDE_PAD, (containerW - p.w) / 2) }}
            >
              {i >= a && i <= b ? (
                <PageView doc={doc} index={p.index} cssW={p.w} cssH={p.h} ink={ink} />
              ) : (
                <div className="page-placeholder">{p.index + 1}</div>
              )}
              {overlay?.(p.index, p.w, p.h)}
            </div>
          ))}
        </div>
      </div>
      <canvas ref={liveRef} className="live-canvas" />
      {children}
    </div>
  );
}

const round5 = (v: number) => Math.round(v * 1e5) / 1e5;
