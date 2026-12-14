// 2단계 임시 진입점: 아무 PDF나 열어 필기를 시험한다. 필기는 저장하지 않는다.
// 3단계(시험지 등록)·4단계(응시)가 생기면 정식 응시 화면으로 대체된다.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getPageSizes, loadPdf, type PageSize, type PDFDocumentProxy } from '../pdf/pdf';
import { PdfInkViewer, type InputStats, type ToolChoice, type ZoomLevel } from '../pdf/PdfInkViewer';
import { defaultTool, InkToolbar } from '../components/InkToolbar';
import { InkController } from '../ink/InkController';

export default function Sandbox() {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<PageSize[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [ink, setInk] = useState(() => new InkController());
  const [tool, setTool] = useState<ToolChoice>(defaultTool);
  const [zoom, setZoom] = useState<ZoomLevel>(1);
  const [canUndo, setCanUndo] = useState(false);
  const [stats, setStats] = useState<InputStats | null>(null);
  const [showDebug, setShowDebug] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => ink.subscribe(() => setCanUndo(ink.canUndo)), [ink]);
  useEffect(() => () => void doc?.loadingTask.destroy(), [doc]);

  const open = async (f: File) => {
    setError('');
    setLoading(true);
    try {
      const d = await loadPdf(new Uint8Array(await f.arrayBuffer()));
      setSizes(await getPageSizes(d));
      setInk(new InkController());
      setCanUndo(false);
      setDoc(d);
      setName(f.name);
    } catch (e) {
      setError(`PDF를 열 수 없습니다: ${(e as Error).message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="take-screen">
      <header className="take-bar">
        <Link to="/" className="bar-btn" aria-label="홈으로">‹ 홈</Link>
        <div className="take-title">필기 테스트 {name && <span className="muted">· {name}</span>}</div>
        <button className="bar-btn" onClick={() => setShowDebug((v) => !v)}>진단</button>
        <button className="bar-btn primary" onClick={() => fileRef.current?.click()}>PDF 열기</button>
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf,.pdf"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) open(f);
            e.target.value = '';
          }}
        />
      </header>

      {doc ? (
        <PdfInkViewer doc={doc} pageSizes={sizes} ink={ink} tool={tool} zoom={zoom} onZoom={setZoom} onStats={setStats}>
          <InkToolbar tool={tool} onTool={setTool} zoom={zoom} onZoom={setZoom} canUndo={canUndo} onUndo={() => ink.undo()} />
        </PdfInkViewer>
      ) : (
        <div className="sandbox-empty">
          <p>모의고사·기출 PDF를 열어서 Apple Pencil로 써 보세요.</p>
          <p className="muted">필기는 저장되지 않습니다 (2단계 점검용 화면).</p>
          <button className="big-btn" onClick={() => fileRef.current?.click()} disabled={loading}>
            {loading ? '여는 중…' : 'PDF 열기'}
          </button>
          {error && <p className="error">{error}</p>}
        </div>
      )}

      {doc && showDebug && stats && (
        <div className="debug-panel" aria-live="off">
          <div>입력: {stats.lastPointerType} · 필압 {stats.lastPressure.toFixed(2)}</div>
          <div>coalesced: {stats.coalescedSupported ? '지원' : '미지원'}</div>
          <div>입력→화면 지연: {stats.avgLatencyMs.toFixed(1)}ms</div>
          <div>획 {stats.penStrokes} · 무시한 손바닥 터치 {stats.ignoredTouches}</div>
          <div>이벤트 {ink.events.length}개</div>
        </div>
      )}
    </div>
  );
}
