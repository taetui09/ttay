import type { PDFDocumentProxy } from './pdf';
import type { PageText } from '../engine/text';
import { normalizeTextItems, type RawTextItem } from './textItems';

/** 모든 페이지의 텍스트 레이어를 엔진 입력 형식으로 */
export async function extractPdfText(doc: PDFDocumentProxy, onProgress?: (done: number, total: number) => void, maxPages = Infinity): Promise<PageText[]> {
  const out: PageText[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const raw = tc.items.filter((it): it is RawTextItem & typeof it => 'str' in it);
    out.push({ page: i - 1, aspect: vp.height / vp.width, items: normalizeTextItems(raw, vp) });
    onProgress?.(i, doc.numPages);
  }
  return out;
}
