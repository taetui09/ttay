// EBSi 원문(정답·해설 등) 앱 안에서 보기. 기기에 저장하지 않는다.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { getPageSizes, loadPdf, type PageSize, type PDFDocumentProxy } from '../../pdf/pdf';
import { PdfInkViewer } from '../../pdf/PdfInkViewer';
import { lastLevel, ebsiSearchUrl, fetchEbsiPdf, fetchErrorText } from './ebsi';

export default function DocViewer() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const src = params.get('src') ?? '';
  const [doc, setDoc] = useState<{ doc: PDFDocumentProxy; sizes: PageSize[]; name: string } | null>(null);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const ac = new AbortController();
    let loaded: PDFDocumentProxy | undefined;
    setError('');
    setDoc(null);
    (async () => {
      try {
        setProgress('EBSi에서 받는 중…');
        const file = await fetchEbsiPdf(src, (d, t) => setProgress(`EBSi에서 받는 중… ${t ? Math.round((d / t) * 100) + '%' : `${(d / 1048576).toFixed(1)}MB`}`), ac.signal);
        loaded = await loadPdf(new Uint8Array(await file.arrayBuffer()));
        setDoc({ doc: loaded, sizes: await getPageSizes(loaded), name: file.name });
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setError(fetchErrorText(e));
      } finally {
        setProgress('');
      }
    })();
    return () => {
      ac.abort();
      void loaded?.loadingTask.destroy();
    };
  }, [src]);

  return (
    <div className="take-screen">
      <header className="take-bar">
        <button className="bar-btn" onClick={() => (history.length > 1 ? nav(-1) : nav('/ebsi'))}>‹ 이전</button>
        <div className="take-title">
          원문 보기 <span className="muted">· 출처 EBSi{doc ? ` · ${doc.name}` : ''}</span>
        </div>
        <a className="bar-btn" href={src} target="_blank" rel="noopener noreferrer">새 탭 ↗</a>
      </header>
      {doc ? (
        <PdfInkViewer doc={doc.doc} pageSizes={doc.sizes} readOnly zoom={1} />
      ) : (
        <div className="sandbox-empty">
          {progress && <p>{progress}</p>}
          {error && (
            <>
              <p className="error">{error}</p>
              <nav className="home-actions">
                <a className="big-btn" href={src} target="_blank" rel="noopener noreferrer">새 탭에서 열기 ↗</a>
                <a className="big-btn ghost" href={ebsiSearchUrl(lastLevel())} target="_blank" rel="noopener noreferrer">EBSi 검색 페이지 ↗</a>
                <Link className="big-btn ghost" to="/ebsi">EBSi 기출 찾기로</Link>
              </nav>
            </>
          )}
        </div>
      )}
    </div>
  );
}
