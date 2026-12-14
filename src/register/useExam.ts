import { useEffect, useState } from 'react';
import { applyingFromServer, db } from '../db/db';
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
      let pdf = e.pdf;
      if (pdf.size === 0) {
        // 다른 기기에서 동기화된 시험지: EBSi 원문 또는 서버 파일함에서 받아 이 기기에 저장
        const { fetchMissingPdf } = await import('../sync/sync');
        const got = await fetchMissingPdf(e);
        if (cancelled) return;
        if (!got) throw new Error('이 기기에 시험지 PDF가 없습니다. 인터넷 연결과 로그인(설정 → 기기 동기화)을 확인하거나, PDF를 올린 기기에서 동기화가 끝났는지 확인해 주세요.');
        pdf = got;
        await applyingFromServer(() => db.exams.update(e.id, { pdf: got }));
      }
      loaded = await loadPdf(new Uint8Array(await pdf.arrayBuffer()));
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
