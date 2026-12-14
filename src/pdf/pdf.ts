import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type { PDFDocumentProxy };

export interface PageSize {
  /** PDF 포인트 단위 (scale 1, 회전 반영) */
  w: number;
  h: number;
}

export async function loadPdf(data: ArrayBuffer | Uint8Array): Promise<PDFDocumentProxy> {
  const base = import.meta.env.BASE_URL;
  return pdfjs.getDocument({
    data,
    cMapUrl: `${base}pdfjs/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}pdfjs/standard_fonts/`,
    wasmUrl: `${base}pdfjs/wasm/`,
    iccUrl: `${base}pdfjs/iccs/`,
  }).promise;
}

export async function getPageSizes(doc: PDFDocumentProxy): Promise<PageSize[]> {
  const sizes: PageSize[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    sizes.push({ w: vp.width, h: vp.height });
  }
  return sizes;
}

/** SPEC 6장: 페이지당 약 1,600만 픽셀 상한 */
export const MAX_CANVAS_PIXELS = 16_000_000;

/** CSS 크기 → 캔버스 배율 (devicePixelRatio 반영, 상한 적용) */
export function canvasScaleFor(cssW: number, cssH: number, maxPixels = MAX_CANVAS_PIXELS): number {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const cap = Math.sqrt(maxPixels / Math.max(1, cssW * cssH));
  return Math.min(dpr, cap);
}

/** Safari는 캔버스 메모리를 늦게 돌려주므로 크기를 0으로 만들어 즉시 해제한다. */
export function releaseCanvas(c: HTMLCanvasElement | null) {
  if (!c) return;
  c.width = 0;
  c.height = 0;
}
