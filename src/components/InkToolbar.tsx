// 떠 있는 작은 필기 도구 바 (SPEC 3-3). 펜 3개·형광펜은 선택된 상태에서 한 번 더 탭하면 색·굵기 창이 열린다.
import { useState } from 'react';
import type { ToolChoice, ZoomLevel } from '../pdf/PdfInkViewer';
import { HIGHLIGHTER_SIZES, PEN_SIZES } from '../ink/render';

export const PEN_PALETTE = ['#111111', '#5f6368', '#e0262b', '#ff7a00', '#1f9e4a', '#1f5fe0', '#00a3c4', '#7b3fe4', '#d6338f', '#8b5a2b'];
export const HIGHLIGHT_PALETTE = ['#ffd400', '#7ee07e', '#ff8fcf', '#7cc7ff'];

interface Slot {
  color: string;
  size: number;
}
interface Slots {
  pens: Slot[];
  hl: Slot;
}
const KEY = 'inkSlots';
const DEFAULT_SLOTS: Slots = {
  pens: [
    { color: '#111111', size: PEN_SIZES[2] },
    { color: '#e0262b', size: PEN_SIZES[2] },
    { color: '#1f5fe0', size: PEN_SIZES[2] },
  ],
  hl: { color: '#ffd400', size: HIGHLIGHTER_SIZES[1] },
};

function loadSlots(): Slots {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '') as Slots;
    if (s?.pens?.length === 3 && s.hl?.color) return s;
  } catch {
    /* 처음 */
  }
  return DEFAULT_SLOTS;
}

/** 응시·필기 화면의 처음 도구: 저장된 1번 펜 */
export function defaultTool(): ToolChoice {
  const p = loadSlots().pens[0];
  return { kind: 'pen', color: p.color, size: p.size, slot: 0 };
}

interface Props {
  tool: ToolChoice;
  onTool: (t: ToolChoice) => void;
  zoom: ZoomLevel;
  onZoom: (z: ZoomLevel) => void;
  canUndo: boolean;
  onUndo: () => void;
}

const ZOOMS: { z: ZoomLevel; label: string }[] = [
  { z: 1, label: '맞춤' },
  { z: 1.25, label: '125' },
  { z: 1.5, label: '150' },
];

type Editing = { kind: 'pen'; slot: number } | { kind: 'hl' } | null;

export function InkToolbar({ tool, onTool, zoom, onZoom, canUndo, onUndo }: Props) {
  const [slots, setSlots] = useState<Slots>(loadSlots);
  const [editing, setEditing] = useState<Editing>(null);

  const save = (s: Slots) => {
    setSlots(s);
    localStorage.setItem(KEY, JSON.stringify(s));
  };

  const pickPen = (i: number) => {
    const active = tool.kind === 'pen' && tool.slot === i;
    if (active) return setEditing(editing?.kind === 'pen' && editing.slot === i ? null : { kind: 'pen', slot: i });
    setEditing(null);
    onTool({ kind: 'pen', ...slots.pens[i], slot: i });
  };
  const pickHl = () => {
    if (tool.kind === 'highlighter') return setEditing(editing?.kind === 'hl' ? null : { kind: 'hl' });
    setEditing(null);
    onTool({ kind: 'highlighter', ...slots.hl });
  };

  const update = (patch: Partial<Slot>) => {
    if (!editing) return;
    if (editing.kind === 'pen') {
      const pens = slots.pens.map((p, i) => (i === editing.slot ? { ...p, ...patch } : p));
      save({ ...slots, pens });
      onTool({ kind: 'pen', ...pens[editing.slot], slot: editing.slot });
    } else {
      const hl = { ...slots.hl, ...patch };
      save({ ...slots, hl });
      onTool({ kind: 'highlighter', ...hl });
    }
  };

  const cur = editing?.kind === 'pen' ? slots.pens[editing.slot] : editing?.kind === 'hl' ? slots.hl : null;
  const palette = editing?.kind === 'hl' ? HIGHLIGHT_PALETTE : PEN_PALETTE;
  const sizes = editing?.kind === 'hl' ? HIGHLIGHTER_SIZES : PEN_SIZES;

  return (
    <div className="ink-toolbar-wrap">
      {editing && cur && (
        <div className="tool-pop" role="dialog" aria-label={editing.kind === 'hl' ? '형광펜 설정' : `펜 ${editing.slot + 1} 설정`}>
          <div className="pop-colors">
            {palette.map((c) => (
              <button key={c} className={`pop-color ${cur.color === c ? 'on' : ''}`} style={{ background: c }} aria-label={`색 ${c}`} aria-pressed={cur.color === c} onClick={() => update({ color: c })} />
            ))}
          </div>
          <div className="pop-sizes">
            {sizes.map((sz, i) => (
              <button key={sz} className={`pop-size ${cur.size === sz ? 'on' : ''}`} aria-label={`굵기 ${i + 1}단계`} aria-pressed={cur.size === sz} onClick={() => update({ size: sz })}>
                <span
                  style={{
                    width: editing.kind === 'hl' ? 24 : 24,
                    height: Math.max(2, Math.round(sz * (editing.kind === 'hl' ? 500 : 1400))),
                    background: cur.color,
                    opacity: editing.kind === 'hl' ? 0.6 : 1,
                  }}
                />
              </button>
            ))}
          </div>
          <button className="pop-done" onClick={() => setEditing(null)}>닫기</button>
        </div>
      )}
      <div className="ink-toolbar" role="toolbar" aria-label="필기 도구">
        {slots.pens.map((p, i) => {
          const active = tool.kind === 'pen' && tool.slot === i;
          return (
            <button key={i} className={`tb-btn ${active ? 'active' : ''}`} aria-label={`펜 ${i + 1}${active ? ' (한 번 더 탭하면 색·굵기)' : ''}`} aria-pressed={active} onClick={() => pickPen(i)}>
              <span className="pen-dot" style={{ background: p.color, width: 10 + Math.round(p.size * 2200), height: 10 + Math.round(p.size * 2200) }} />
            </button>
          );
        })}
        <button className={`tb-btn ${tool.kind === 'highlighter' ? 'active' : ''}`} aria-label="형광펜" aria-pressed={tool.kind === 'highlighter'} onClick={pickHl}>
          <span className="hl-swatch" style={{ background: slots.hl.color }} />
        </button>
        <button
          className={`tb-btn ${tool.kind === 'eraser' ? 'active' : ''}`}
          aria-label="획 지우개"
          aria-pressed={tool.kind === 'eraser'}
          onClick={() => {
            setEditing(null);
            onTool({ kind: 'eraser' });
          }}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
            <path d="M16 3l5 5-11 11H5l-2-2z M9 19h12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          </svg>
        </button>
        <button className="tb-btn" aria-label="되돌리기" disabled={!canUndo} onClick={onUndo}>
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
            <path d="M9 7H4V2 M4 7a9 9 0 1 1-1 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
        <span className="tb-sep" />
        {ZOOMS.map(({ z, label }) => (
          <button key={z} className={`tb-btn tb-text ${zoom === z ? 'active' : ''}`} aria-label={z === 1 ? '화면 너비 맞춤' : `${label}%`} aria-pressed={zoom === z} onClick={() => onZoom(z)}>
            {label}
          </button>
        ))}
        {!ZOOMS.some((x) => x.z === zoom) && (
          <span className="tb-btn tb-text active" aria-label={`배율 ${Math.round(zoom * 100)}%`}>
            {Math.round(zoom * 100)}
          </span>
        )}
      </div>
    </div>
  );
}
