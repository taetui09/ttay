import { showError } from '../ui/errors';
import { memo, useEffect, useRef } from 'react';
import type { PDFDocumentProxy } from './pdf';
import { canvasScaleFor, releaseCanvas } from './pdf';
import type { InkController } from '../ink/InkController';
import { drawStroke, drawStrokes } from '../ink/render';

interface Props {
  doc: PDFDocumentProxy;
  index: number;
  cssW: number;
  cssH: number;
  ink?: InkController;
}

/** 한 페이지: PDF 캔버스 + 필기 캔버스. 가상화로 화면 근처일 때만 마운트된다. */
export const PageView = memo(function PageView({ doc, index, cssW, cssH, ink }: Props) {
  const pdfHolder = useRef<HTMLDivElement>(null);
  const inkCanvas = useRef<HTMLCanvasElement>(null);

  // PDF 렌더링. 새 캔버스에 다 그린 뒤 교체해서 확대 변경 시 깜빡임을 없앤다.
  useEffect(() => {
    const holder = pdfHolder.current!;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    const canvas = document.createElement('canvas');
    canvas.className = 'pdf-canvas';
    (async () => {
      const page = await doc.getPage(index + 1);
      if (cancelled) return;
      const scale = canvasScaleFor(cssW, cssH);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: (cssW / base.width) * scale });
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      const t = page.render({ canvas, viewport: vp });
      task = t;
      try {
        await t.promise;
      } catch {
        releaseCanvas(canvas);
        return; // 취소됨
      }
      if (cancelled) return releaseCanvas(canvas);
      const old = holder.firstElementChild as HTMLCanvasElement | null;
      holder.replaceChildren(canvas);
      releaseCanvas(old);
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, index, cssW, cssH]);

  // 언마운트 시 PDF 캔버스 메모리 해제
  useEffect(() => {
    const holder = pdfHolder.current!;
    return () => {
      for (const c of holder.querySelectorAll('canvas')) releaseCanvas(c);
    };
  }, []);

  // 필기 캔버스: 이 페이지의 획만 그린다 (SPEC 6장).
  useEffect(() => {
    if (!ink) return;
    const c = inkCanvas.current!;
    // 필기 캔버스는 메모리를 아끼려고 배율을 2로 제한한다.
    const scale = Math.min(2, canvasScaleFor(cssW, cssH));
    c.width = Math.floor(cssW * scale);
    c.height = Math.floor(cssH * scale);
    const ctx = c.getContext('2d');
    if (!ctx) {
      showError('필기 캔버스를 만들 수 없습니다 (메모리 부족).');
      return;
    }
    const redraw = () => {
      ctx.clearRect(0, 0, c.width, c.height);
      drawStrokes(ctx, ink.strokesOnPage(index), c.width, c.height);
    };
    redraw();
    const unsub = ink.subscribePage(index, (ch) => {
      if (ch.kind === 'append') drawStroke(ctx, ch.stroke.tool, ch.stroke.color, ch.stroke.points, c.width, c.height, 0, 0, true, ch.stroke.size);
      else redraw();
    });
    return () => {
      unsub();
    };
  }, [ink, index, cssW, cssH]);

  useEffect(() => {
    const c = inkCanvas.current;
    return () => releaseCanvas(c);
  }, []);

  return (
    <>
      <div ref={pdfHolder} className="pdf-holder" />
      {ink && <canvas ref={inkCanvas} className="ink-canvas" />}
    </>
  );
});
