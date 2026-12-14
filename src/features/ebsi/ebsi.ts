// EBSi 기출 연결 (docs/spec-ext, docs/DECISIONS.md)
// 2026-12-14 확인 결과:
//  - 공개 API 문서 없음. 검색 결과 목록은 previousPaperListAjax.ajax로만 내려오고 robots.txt가 *.ajax$를 막는다
//    → 목록 자동 조회는 하지 않는다. 학년별 공식 검색 페이지를 새 탭으로 연다.
//  - 검색 페이지는 CSP frame-ancestors가 ebs·ebsi 도메인뿐 → 앱 안 iframe 불가.
//  - 원문 PDF(wdown.ebsi.co.kr)는 Access-Control-Allow-Origin: * → 사용자가 붙여넣은 링크를 앱이 직접 받아 열 수 있다.
//  - 검색 페이지는 주소 파라미터(연도·월)를 받지 않는다 → 학년까지만 맞춰 연다.
import type { Level } from '../../config/subjects';

export type DocType = 'question' | 'answer' | 'commentary';
export const DOC_TYPE_LABEL: Record<DocType, string> = { question: '문제지', answer: '정답', commentary: '해설' };

const TARGET_CD: Record<Level, string> = { 1: 'D100', 2: 'D200', 3: 'D300' };

/** 학년별 EBSi 공식 기출문제 검색 페이지 */
export function ebsiSearchUrl(level: Level): string {
  return `https://cloud.ebsi.co.kr/ebs/xip/xipc/previousPaperList.ebs?targetCd=${TARGET_CD[level]}`;
}

export const EBSI_PDF_HOST = 'wdown.ebsi.co.kr';

/** 앱이 직접 받아도 되는 EBSi 원문 PDF 주소인가 (https + wdown.ebsi.co.kr + .pdf) */
export function isEbsiPdfUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' && u.hostname === EBSI_PDF_HOST && /\.pdf$/i.test(u.pathname);
  } catch {
    return false;
  }
}

export interface EbsiUrlInfo {
  /** 경로의 시행일 YYYY-MM-DD */
  date?: string;
  level?: Level;
  /** 파일 이름으로 짐작한 자료 종류 (확실하지 않으므로 사용자가 고친다) */
  docType?: DocType;
}

/**
 * 공개 PDF 주소에서 보이는 정보를 짐작한다. 예:
 *   /W61001/01exam/20260604/go1/sat_main_mun_K51M2L69.pdf  → 2026-06-04, 고1, 문제지(mun)
 *   /W61001/01exam/20260902/go1/s_soc_hsj_46P6VE5C.pdf     → 2026-09-02, 고1, 해설(hsj)
 * 규칙은 공개 링크 두 개에서 본 것뿐이라 등록 화면의 기본값으로만 쓴다.
 */
export function parseEbsiPdfUrl(raw: string): EbsiUrlInfo {
  if (!isEbsiPdfUrl(raw)) return {};
  const path = new URL(raw.trim()).pathname;
  const out: EbsiUrlInfo = {};
  const d = /\/(20\d{2})(\d{2})(\d{2})\//.exec(path);
  if (d) out.date = `${d[1]}-${d[2]}-${d[3]}`;
  const g = /\/go([123])\//i.exec(path);
  if (g) out.level = Number(g[1]) as Level;
  const name = path.split('/').pop()!.toLowerCase();
  if (/(^|_)mun(_|\.)/.test(name)) out.docType = 'question';
  else if (/(^|_)hsj(_|\.)/.test(name)) out.docType = 'commentary';
  return out;
}

export type FetchErrorKind = 'invalid' | 'offline' | 'blocked' | 'http' | 'not-pdf';

export class EbsiFetchError extends Error {
  constructor(public kind: FetchErrorKind, message: string, public status?: number) {
    super(message);
  }
}

/** 오류를 사용자에게 보여줄 문장 (검색 실패와 접근 제한을 구분: 수용 기준) */
export function fetchErrorText(e: unknown): string {
  if (!(e instanceof EbsiFetchError)) return `알 수 없는 오류: ${(e as Error)?.message ?? e}`;
  switch (e.kind) {
    case 'invalid':
      return 'EBSi 원문 PDF 주소(https://wdown.ebsi.co.kr/…pdf)가 아닙니다. EBSi에서 PDF를 연 뒤 그 주소를 복사해 붙여넣으세요.';
    case 'offline':
      return '인터넷에 연결되어 있지 않습니다. 연결 후 다시 시도하세요.';
    case 'blocked':
      return 'EBSi 서버가 응답하지 않거나 이 앱의 접근을 막았습니다. [새 탭에서 열기]로 EBSi에서 직접 보거나, PDF를 내려받아 [내 PDF 가져오기]로 등록하세요.';
    case 'http':
      return e.status === 404
        ? '링크가 만료되었거나 없는 파일입니다 (404). EBSi 검색 페이지에서 다시 찾아 주세요.'
        : `EBSi 서버 오류 (${e.status}). 잠시 후 다시 시도하세요.`;
    case 'not-pdf':
      return '받은 내용이 PDF가 아닙니다 (로그인 페이지나 안내 페이지일 수 있음). EBSi에서 직접 열어 확인하세요.';
  }
}

/** 사용자가 고른 EBSi 원문 PDF 하나를 받는다. 사용자 동작마다 한 번, 동시 요청 없음. */
export async function fetchEbsiPdf(
  url: string,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<File> {
  if (!isEbsiPdfUrl(url)) throw new EbsiFetchError('invalid', 'invalid url');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new EbsiFetchError('offline', 'offline');
  let res: Response;
  try {
    res = await fetch(url.trim(), { mode: 'cors', credentials: 'omit', signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    // fetch의 TypeError는 네트워크 실패와 CORS 거부를 구분해 주지 않는다
    throw new EbsiFetchError(navigator.onLine === false ? 'offline' : 'blocked', (e as Error).message);
  }
  if (!res.ok) throw new EbsiFetchError('http', `HTTP ${res.status}`, res.status);
  const total = Number(res.headers.get('content-length')) || 0;
  const chunks: Uint8Array[] = [];
  let done = 0;
  if (res.body) {
    const reader = res.body.getReader();
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      chunks.push(value);
      done += value.length;
      onProgress?.(done, total);
    }
  } else {
    const b = new Uint8Array(await res.arrayBuffer());
    chunks.push(b);
    onProgress?.(b.length, b.length);
  }
  const blob = new Blob(chunks as BlobPart[], { type: 'application/pdf' });
  const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...head) !== '%PDF-') throw new EbsiFetchError('not-pdf', 'not a pdf');
  const name = decodeURIComponent(new URL(url.trim()).pathname.split('/').pop() || 'ebsi.pdf');
  return new File([blob], name, { type: 'application/pdf' });
}

const LAST_LEVEL_KEY = 'ebsiLastLevel';
export function lastLevel(): Level {
  const v = Number(localStorage.getItem(LAST_LEVEL_KEY));
  return v === 1 || v === 2 || v === 3 ? v : 3;
}
export function rememberLevel(l: Level) {
  localStorage.setItem(LAST_LEVEL_KEY, String(l));
}
