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

/**
 * 캡처에서 가장 큰 밝은 영역(흰 표 카드)의 범위. 어두운 사진 보기 화면·상태 표시줄을 빼서
 * 인식기가 바탕을 어둡게 보고 옅은 회색 숫자를 놓치는 일을 막는다. 못 찾으면 null.
 */
function brightCardBox(bitmap: ImageBitmap): { x: number; y: number; w: number; h: number } | null {
  const k = Math.min(1, 320 / bitmap.width);
  const W = Math.max(1, Math.round(bitmap.width * k));
  const H = Math.max(1, Math.round(bitmap.height * k));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H).data;
  releaseCanvas(c);
  const bright = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) bright[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2] > 200 ? 1 : 0;
  const seen = new Uint8Array(W * H);
  let best: { x0: number; y0: number; x1: number; y1: number; n: number } | null = null;
  const stack: number[] = [];
  for (let s = 0; s < W * H; s++) {
    if (!bright[s] || seen[s]) continue;
    const b = { x0: W, y0: H, x1: 0, y1: 0, n: 0 };
    stack.push(s);
    seen[s] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % W;
      const y = (i - x) / W;
      b.n++;
      if (x < b.x0) b.x0 = x;
      if (x > b.x1) b.x1 = x;
      if (y < b.y0) b.y0 = y;
      if (y > b.y1) b.y1 = y;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
        if (j >= 0 && bright[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    if (!best || b.n > best.n) best = b;
  }
  if (!best) return null;
  const area = (best.x1 - best.x0 + 1) * (best.y1 - best.y0 + 1);
  // 이미 거의 전체가 밝은 캡처면 자르지 않는다
  if (area < W * H * 0.06 || area > W * H * 0.85) return null;
  const m = 2; // 가장자리 여유
  const x0 = Math.max(0, best.x0 - m) / k;
  const y0 = Math.max(0, best.y0 - m) / k;
  const x1 = Math.min(W, best.x1 + 1 + m) / k;
  const y1 = Math.min(H, best.y1 + 1 + m) / k;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** 표 괘선 지우기: 가로·세로로 길게 이어진 검은 선(너비·높이의 1/5 이상)은 글자가 아니다. 굵은 괘선이 있으면 인식이 무너진다. */
function eraseRules(d: Uint8ClampedArray, W: number, H: number) {
  const black = (x: number, y: number) => d[(y * W + x) * 4] === 0;
  const white = (x: number, y: number) => {
    const i = (y * W + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = 255;
  };
  const runs: [number, number, number, boolean][] = []; // [고정 좌표, 시작, 끝, 가로?]
  const minH = Math.max(40, W / 5);
  for (let y = 0; y < H; y++) {
    let s = -1;
    for (let x = 0; x <= W; x++) {
      if (x < W && black(x, y)) { if (s < 0) s = x; }
      else if (s >= 0) { if (x - s >= minH) runs.push([y, s, x, true]); s = -1; }
    }
  }
  const minV = Math.max(40, H / 5);
  for (let x = 0; x < W; x++) {
    let s = -1;
    for (let y = 0; y <= H; y++) {
      if (y < H && black(x, y)) { if (s < 0) s = y; }
      else if (s >= 0) { if (y - s >= minV) runs.push([x, s, y, false]); s = -1; }
    }
  }
  for (const [c, a, b, horiz] of runs) for (let t = a; t < b; t++) (horiz ? white(t, c) : white(c, t));
}

/** 캡처 이미지(등급컷 표 등)를 글자로 읽는다. 줄 순서를 지키도록 한 덩어리 글로 본다. */
export async function ocrImage(image: Blob, onMsg?: (m: string) => void): Promise<string> {
  onMsg?.('글자 인식 준비 중… (처음 한 번은 인식 파일을 받습니다)');
  const bitmap = await createImageBitmap(image);
  const box = brightCardBox(bitmap) ?? { x: 0, y: 0, w: bitmap.width, h: bitmap.height };
  // 작은 캡처는 키우고, 아주 큰 것은 줄인다 (인식 정확도·속도)
  const scale = Math.min(3, Math.max(1, 2400 / box.w), Math.sqrt(OCR_MAX_PIXELS / (box.w * box.h)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(box.w * scale);
  canvas.height = Math.round(box.h * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, box.x, box.y, box.w, box.h, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  // 흑백으로: 옅은 회색·파란 숫자도 검게, 표 괘선·머리줄 바탕(아주 옅은 회색)은 희게
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] < 205 ? 0 : 255;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  eraseRules(d, canvas.width, canvas.height);
  ctx.putImageData(img, 0, 0);
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  const base = import.meta.env.BASE_URL;
  const worker = await createWorker(['kor', 'eng'], OEM.LSTM_ONLY, {
    workerPath: `${base}tesseract/worker.min.js`,
    corePath: `${base}tesseract/core`,
    langPath: `${base}tesseract/lang`,
    gzip: true,
  });
  try {
    onMsg?.('이미지 읽는 중…');
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: '1' });
    const { data } = await worker.recognize(canvas);
    return data.text;
  } finally {
    releaseCanvas(canvas);
    await worker.terminate();
  }
}
