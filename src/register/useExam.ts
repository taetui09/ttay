import { useEffect, useState } from 'react';
import { db } from '../db/db';
import type { Exam } from '../db/types';
import { getPageSizes, loadPdf, type PageSize, type PDFDocumentProxy } from '../pdf/pdf';

/** 저장된 시험지와 그 PDF를 불러온다. */
export function useExamPdf(id: string | undefined) {
  const [exam, setExam] = useState<Exam | null | undefined>(undefined);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageSizes, setPageSizes] = useState<PageSize[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    let loaded: PDFDocumentProxy | null = null;
    (async () => {
      const e = await db.exams.get(id);
      if (cancelled) return;
      setExam(e ?? null);
      if (!e) return;
      if (e.pdf.size === 0) throw new Error('이 시험지는 PDF 없이 백업에서 가져왔습니다. 응시와 리플레이를 하려면 PDF를 포함한 백업이 필요합니다.');
      loaded = await loadPdf(new Uint8Array(await e.pdf.arrayBuffer()));
      const sizes = await getPageSizes(loaded);
      if (cancelled) return void loaded.loadingTask.destroy();
      setPageSizes(sizes);
      setDoc(loaded);
    })().catch((err) => setError((err as Error).message));
    return () => {
      cancelled = true;
      loaded?.loadingTask.destroy();
    };
  }, [id]);

  return { exam, setExam, doc, pageSizes, error };
}
