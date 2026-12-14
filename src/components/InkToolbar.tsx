import type { ToolChoice, ZoomLevel } from '../pdf/PdfInkViewer';

export const PEN_COLORS = [
  { color: '#111111', label: '검정' },
  { color: '#e0262b', label: '빨강' },
  { color: '#1f5fe0', label: '파랑' },
];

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

/** 떠 있는 작은 필기 도구 바 (SPEC 3-3) */
export function InkToolbar({ tool, onTool, zoom, onZoom, canUndo, onUndo }: Props) {
  return (
    <div className="ink-toolbar" role="toolbar" aria-label="필기 도구">
      {PEN_COLORS.map((p) => {
        const active = tool.kind === 'pen' && tool.color === p.color;
        return (
          <button
            key={p.color}
            className={`tb-btn ${active ? 'active' : ''}`}
            aria-label={`펜 ${p.label}`}
            aria-pressed={active}
            onClick={() => onTool({ kind: 'pen', color: p.color })}
          >
            <span className="pen-dot" style={{ background: p.color }} />
          </button>
        );
      })}
      <button
        className={`tb-btn ${tool.kind === 'highlighter' ? 'active' : ''}`}
        aria-label="형광펜"
        aria-pressed={tool.kind === 'highlighter'}
        onClick={() => onTool({ kind: 'highlighter' })}
      >
        <span className="hl-swatch" />
      </button>
      <button
        className={`tb-btn ${tool.kind === 'eraser' ? 'active' : ''}`}
        aria-label="획 지우개"
        aria-pressed={tool.kind === 'eraser'}
        onClick={() => onTool({ kind: 'eraser' })}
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
        <button
          key={z}
          className={`tb-btn tb-text ${zoom === z ? 'active' : ''}`}
          aria-label={z === 1 ? '화면 너비 맞춤' : `${label}%`}
          aria-pressed={zoom === z}
          onClick={() => onZoom(z)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
