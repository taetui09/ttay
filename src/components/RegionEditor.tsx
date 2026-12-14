// SPEC 3-2-3 인식 결과 확인 화면. 문항 박스를 반투명으로 덮고 번호를 붙인다.
// 박스를 탭해 고르면 모서리 손잡이(44px)로 크기를 바꿀 수 있고, 빠진 번호는 박스를 새로 그린다.
// 펜·손가락 모두 조작 가능 (docs/DECISIONS.md). 손잡이·그리기 층 밖에서 손가락은 스크롤.
import { useCallback, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { NormRect, PassageSet, Question } from '../db/types';
import type { SubjectDef } from '../config/subjects';
import type { PageSize, PDFDocumentProxy } from '../pdf/pdf';
import { PdfInkViewer, type ZoomLevel } from '../pdf/PdfInkViewer';

type Sel = { kind: 'q'; no: number } | { kind: 'set'; id: string; i: number };

interface Props {
  doc: PDFDocumentProxy;
  pageSizes: PageSize[];
  pages: number[];
  subject: SubjectDef;
  questions: Question[];
  sets: PassageSet[];
  onChange: (questions: Question[], sets: PassageSet[]) => void;
}

const MIN = 0.01;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function resize(r: NormRect, corner: number, x: number, y: number): NormRect {
  // corner: 0 왼위, 1 오른위, 2 오른아래, 3 왼아래
  let x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h;
  if (corner === 0 || corner === 3) x0 = Math.min(x, x1 - MIN);
  else x1 = Math.max(x, x0 + MIN);
  if (corner === 0 || corner === 1) y0 = Math.min(y, y1 - MIN);
  else y1 = Math.max(y, y0 + MIN);
  return { x: clamp01(x0), y: clamp01(y0), w: clamp01(x1) - clamp01(x0), h: clamp01(y1) - clamp01(y0) };
}

export function RegionEditor({ doc, pageSizes, pages, subject, questions, sets, onChange }: Props) {
  const [sel, setSel] = useState<Sel | null>(null);
  /** 박스를 새로 그릴 문항 번호 */
  const [drawFor, setDrawFor] = useState<number | null>(null);
  const [zoom, setZoom] = useState<ZoomLevel>(1);
  const [draft, setDraft] = useState<{ page: number; r: NormRect } | null>(null);
  const drag = useRef<{ page: number; corner: number; el: HTMLElement } | null>(null);
  const drawStart = useRef<{ page: number; x: number; y: number; el: HTMLElement } | null>(null);

  const N = subject.questionCount;
  const found = new Set(questions.map((q) => q.no));
  const missing: number[] = [];
  for (let n = 1; n <= N; n++) if (!found.has(n)) missing.push(n);

  const norm = (el: HTMLElement, e: RPointerEvent) => {
    const r = el.getBoundingClientRect();
    return { x: clamp01((e.clientX - r.left) / r.width), y: clamp01((e.clientY - r.top) / r.height) };
  };

  const updateRect = useCallback(
    (s: Sel, fn: (r: NormRect) => NormRect) => {
      if (s.kind === 'q') {
        onChange(
          questions.map((q) => (q.no === s.no ? { ...q, rects: [fn(q.rects[0]), ...q.rects.slice(1)] } : q)),
          sets,
        );
      } else {
        onChange(
          questions,
          sets.map((st) =>
            st.id === s.id
              ? { ...st, rects: st.rects.map((r, i) => (i === s.i ? { ...r, ...fn(r) } : r)) }
              : st,
          ),
        );
      }
    },
    [questions, sets, onChange],
  );

  const selectedRect = (page: number): NormRect | null => {
    if (!sel) return null;
    if (sel.kind === 'q') {
      const q = questions.find((x) => x.no === sel.no);
      return q && q.page === page ? q.rects[0] : null;
    }
    const r = sets.find((s) => s.id === sel.id)?.rects[sel.i];
    return r && r.page === page ? r : null;
  };

  // ---- 모서리 끌기 ----
  const onHandleDown = (page: number, corner: number) => (e: RPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const el = (e.currentTarget.closest('[data-page]') as HTMLElement) ?? e.currentTarget;
    drag.current = { page, corner, el };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 무시 */
    }
  };
  const onHandleMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !sel) return;
    const { x, y } = norm(d.el, e);
    updateRect(sel, (r) => resize(r, d.corner, x, y));
  };
  const onHandleUp = () => {
    drag.current = null;
  };

  // ---- 새 박스 그리기 ----
  const onDrawDown = (page: number) => (e: RPointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget.closest('[data-page]') as HTMLElement;
    const p = norm(el, e);
    drawStart.current = { page, ...p, el };
    setDraft({ page, r: { x: p.x, y: p.y, w: 0, h: 0 } });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 무시 */
    }
  };
  const onDrawMove = (e: RPointerEvent<HTMLDivElement>) => {
    const s = drawStart.current;
    if (!s) return;
    const p = norm(s.el, e);
    setDraft({ page: s.page, r: { x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) } });
  };
  const onDrawUp = () => {
    const s = drawStart.current;
    drawStart.current = null;
    const d = draft;
    setDraft(null);
    if (!s || !d || drawFor == null || d.r.w < MIN || d.r.h < MIN) return;
    const no = drawFor;
    const existing = questions.find((q) => q.no === no);
    const q: Question = existing
      ? { ...existing, page: d.page, rects: [d.r] }
      : {
          no,
          page: d.page,
          rects: [d.r],
          points: subject.defaultPoints,
          type: subject.questionType(no),
          setId: sets.find((st) => no >= st.from && no <= st.to)?.id,
        };
    onChange([...questions.filter((x) => x.no !== no), q].sort((a, b) => a.no - b.no), sets);
    setDrawFor(null);
    setSel({ kind: 'q', no });
  };

  const overlay = (page: number, w: number, h: number) => {
    const sr = selectedRect(page);
    return (
      <div className="region-layer">
        {sets.flatMap((s) =>
          s.rects.map((r, i) =>
            r.page !== page ? null : (
              <div
                key={`${s.id}-${i}`}
                className={`region set ${sel?.kind === 'set' && sel.id === s.id && sel.i === i ? 'selected' : ''}`}
                style={{ left: r.x * w, top: r.y * h, width: r.w * w, height: r.h * h }}
                onClick={() => setSel({ kind: 'set', id: s.id, i })}
              >
                <span className="region-label">
                  [{s.from}~{s.to}]
                </span>
              </div>
            ),
          ),
        )}
        {questions
          .filter((q) => q.page === page)
          .map((q) => {
            const r = q.rects[0];
            return (
              <div
                key={q.no}
                className={`region q ${sel?.kind === 'q' && sel.no === q.no ? 'selected' : ''}`}
                style={{ left: r.x * w, top: r.y * h, width: r.w * w, height: r.h * h }}
                onClick={() => setSel({ kind: 'q', no: q.no })}
              >
                <span className="region-label">{q.no}</span>
              </div>
            );
          })}
        {sr &&
          drawFor == null &&
          [
            [sr.x, sr.y],
            [sr.x + sr.w, sr.y],
            [sr.x + sr.w, sr.y + sr.h],
            [sr.x, sr.y + sr.h],
          ].map(([x, y], corner) => (
            <div
              key={corner}
              className="region-handle"
              style={{ left: x * w, top: y * h }}
              onPointerDown={onHandleDown(page, corner)}
              onPointerMove={onHandleMove}
              onPointerUp={onHandleUp}
              onPointerCancel={onHandleUp}
            />
          ))}
        {drawFor != null && (
          <div className="draw-layer" onPointerDown={onDrawDown(page)} onPointerMove={onDrawMove} onPointerUp={onDrawUp} onPointerCancel={onDrawUp}>
            {draft?.page === page && (
              <div className="region q draft" style={{ left: draft.r.x * w, top: draft.r.y * h, width: draft.r.w * w, height: draft.r.h * h }}>
                <span className="region-label">{drawFor}</span>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="region-editor">
      <div className="region-summary">
        <strong className={missing.length ? 'warn' : 'ok'}>
          {N - missing.length}/{N} 인식됨
        </strong>
        {missing.length > 0 && (
          <span className="missing">
            빠진 번호:
            {missing.map((n) => (
              <button key={n} className={`chip-btn ${drawFor === n ? 'active' : ''}`} onClick={() => setDrawFor(drawFor === n ? null : n)}>
                {n}
              </button>
            ))}
          </span>
        )}
        <span className="spacer" />
        {sel?.kind === 'q' && drawFor == null && (
          <button className="chip-btn" onClick={() => setDrawFor(sel.no)}>
            {sel.no}번 다시 그리기
          </button>
        )}
        {[1, 1.25, 1.5].map((z) => (
          <button key={z} className={`chip-btn ${zoom === z ? 'active' : ''}`} onClick={() => setZoom(z as ZoomLevel)}>
            {z === 1 ? '맞춤' : `${z * 100}`}
          </button>
        ))}
      </div>
      {drawFor != null && <div className="draw-hint">{drawFor}번 문항 영역을 펜이나 손가락으로 끌어서 그리세요. (취소: 번호 다시 누르기)</div>}
      <PdfInkViewer doc={doc} pageSizes={pageSizes} pages={pages} zoom={zoom} onZoom={setZoom} overlay={overlay} />
    </div>
  );
}
