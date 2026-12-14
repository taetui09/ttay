// SPEC 4-1 2순위: 텍스트 레이어가 없는 스캔 PDF용 OCR 폴백 (tesseract.js, kor+eng).
// 등록할 때 한 번만 실행하고 결과(문항 영역)를 저장한다.
import type { PDFDocumentProxy } from './pdf';
import { releaseCanvas } from './pdf';
import type { PageText, TextItem } from '../engine/text';

/** OCR용 렌더링 배율 (SPEC: 2배 해상도). 페이지당 픽셀 상한도 둔다. */
const OCR_SCALE = 2;
const OCR_MAX_PIXELS = 8_000_000;

export async function ocrPdf(
  doc: PDFDocumentProxy,
  onProgress?: (done: number, total: number, phase: 'load' | 'page') => void,
): Promise<PageText[]> {
  onProgress?.(0, doc.numPages, 'load');
  // 무거운 라이브러리라서 필요할 때만 불러온다.
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  const base = import.meta.env.BASE_URL;
  const worker = await createWorker(['kor', 'eng'], OEM.LSTM_ONLY, {
    workerPath: `${base}tesseract/worker.min.js`,
    corePath: `${base}tesseract/core`,
    langPath: `${base}tesseract/lang`,
    gzip: true,
  });
  await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO, preserve_interword_spaces: '1' });

  const pages: PageText[] = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const base1 = page.getViewport({ scale: 1 });
      const scale = Math.min(OCR_SCALE, Math.sqrt(OCR_MAX_PIXELS / (base1.width * base1.height)));
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      await page.render({ canvas, viewport: vp }).promise;
      const { data } = await worker.recognize(canvas, {}, { blocks: true });
      const W = canvas.width;
      const H = canvas.height;
      releaseCanvas(canvas);
      const items: TextItem[] = [];
      for (const b of data.blocks ?? [])
        for (const p of b.paragraphs)
          for (const l of p.lines)
            for (const w of l.words) {
              const t = w.text.trim();
              if (!t) continue;
              const { x0, y0, x1, y1 } = w.bbox;
              items.push({ str: t, x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H });
            }
      pages.push({ page: i - 1, aspect: H / W, items });
      onProgress?.(i, doc.numPages, 'page');
    }
  } finally {
    await worker.terminate();
  }
  return pages;
}
