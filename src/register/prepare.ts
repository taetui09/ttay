// 시험지 등록: PDF 읽기 → (텍스트 레이어) → 자동 인식 → 필요하면 OCR 폴백. SPEC 3-2, 4-1.
import { getPageSizes, loadPdf, type PageSize, type PDFDocumentProxy } from '../pdf/pdf';
import { extractPdfText } from '../pdf/extractText';
import { ocrPdf } from '../pdf/ocr';
import { analyzeLayout, detectRegions, type DetectResult } from '../engine/detectRegions';
import type { PageText } from '../engine/text';
import { enabledSubjects, type SubjectDef, type SubjectId } from '../config/subjects';

export interface PreparedPdf {
  file: File;
  doc: PDFDocumentProxy;
  pageSizes: PageSize[];
  text: PageText[];
  /** 텍스트 레이어에 글자가 있는가 */
  hasText: boolean;
  guessSubject?: SubjectId;
  guessTitle?: string;
}

export type Progress = { phase: 'read' | 'text' | 'ocr-load' | 'ocr' | 'detect'; done: number; total: number };

const compact = (s: string) => s.replace(/\s+/g, '');

export function guessFromFirstPage(text: PageText | undefined): { subject?: SubjectId; title?: string } {
  if (!text) return {};
  const all = text.items.map((i) => i.str).join(' ');
  const c = compact(all);
  // 제목("수학 영역")은 그림인 경우가 많아서 "제 2 교시"도 본다.
  const period = /제(\d)교시/.exec(c);
  const subject = (enabledSubjects.find((s) => c.includes(`${s.label}영역`)) ??
    enabledSubjects.find((s) => period && s.period === Number(period[1])))?.id as SubjectId | undefined;
  let title: string | undefined;
  const flat = all.replace(/\s+/g, ' ');
  const m = /(\d{4})\s*학년도.*?(\d{1,2})\s*월\s*(모의평가|모의고사|학력평가|전국연합학력평가)/.exec(flat);
  if (m) title = `${m[1]} ${m[2]}월 ${m[3] === '모의평가' ? '모평' : m[3]}`;
  else if (/(\d{4})\s*학년도\s*대학수학능력시험\s*문제지/.test(flat)) title = `${/(\d{4})/.exec(flat)![1]} 수능`;
  return { subject, title };
}

export async function preparePdf(file: File, onProgress?: (p: Progress) => void): Promise<PreparedPdf> {
  onProgress?.({ phase: 'read', done: 0, total: 1 });
  const doc = await loadPdf(new Uint8Array(await file.arrayBuffer()));
  const pageSizes = await getPageSizes(doc);
  const text = await extractPdfText(doc, (done, total) => onProgress?.({ phase: 'text', done, total }));
  const chars = text.reduce((a, p) => a + p.items.reduce((b, i) => b + i.str.trim().length, 0), 0);
  const g = guessFromFirstPage(text[0]);
  return { file, doc, pageSizes, text, hasText: chars > 50, guessSubject: g.subject, guessTitle: g.title };
}

/** 텍스트 레이어에서 찾은 선택과목 (스캔 PDF면 빈 배열) */
export function electivesInPdf(prep: PreparedPdf, subject: SubjectDef): string[] {
  if (!prep.hasText || !subject.electives.length) return [];
  return [...new Set(analyzeLayout(prep.text, subject).map((l) => l.elective).filter((e): e is string => !!e))];
}

export async function runDetection(
  prep: PreparedPdf,
  subject: SubjectDef,
  elective: string | undefined,
  onProgress?: (p: Progress) => void,
): Promise<{ result: DetectResult; method: 'text' | 'ocr' }> {
  onProgress?.({ phase: 'detect', done: 0, total: 1 });
  let result = detectRegions(prep.text, { subject, elective });
  // 2순위: 텍스트 레이어가 비었거나 인식된 문항이 50% 미만이면 OCR (SPEC 4-1)
  if (!prep.hasText || result.questions.length < subject.questionCount * 0.5) {
    const ocrText = await ocrPdf(prep.doc, (done, total, phase) =>
      onProgress?.({ phase: phase === 'load' ? 'ocr-load' : 'ocr', done, total }),
    );
    const ocrResult = detectRegions(ocrText, { subject, elective, ocr: true });
    if (ocrResult.questions.length > result.questions.length) return { result: ocrResult, method: 'ocr' };
  }
  return { result, method: 'text' };
}

export const progressLabel = (p: Progress) => {
  switch (p.phase) {
    case 'read':
      return 'PDF 여는 중…';
    case 'text':
      return `글자 정보 읽는 중 ${p.done}/${p.total}`;
    case 'detect':
      return '문항 찾는 중…';
    case 'ocr-load':
      return 'OCR 준비 중… (처음 한 번 약 16MB 내려받음)';
    case 'ocr':
      return `스캔 페이지 글자 인식 중 ${p.done}/${p.total}`;
  }
};
