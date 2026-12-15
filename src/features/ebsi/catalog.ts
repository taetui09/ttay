// EBSi 원문 PDF 링크 묶음 → 회차·과목별 자료(문제지·정답·해설)로 정리.
// 파일 이름 규칙은 EBSi 공개 페이지에서 본 것뿐이다 (2026-12-14):
//   /20251014/go1/kor_mun_21W84RL8.pdf, math_mun_…, eng_1_mun_…, s_his_1_mun_…, s_soc_mun_…, g_sci_mun_…  (문제지 = mun)
//   /20260902/go1/s_soc_hsj_46P6VE5C.pdf  (정답 및 해설 = hsj)
// 모르는 이름은 '기타'로 두고, 같은 회차·과목의 해설 후보로만 쓴다.
import type { Level, SubjectId } from '../../config/subjects';
import { EBSI_PDF_HOST, isEbsiPdfUrl, type DocType } from './ebsi';

const BASE = `https://${EBSI_PDF_HOST}/W61001/01exam`;

/** 파일 이름 앞부분 → 앱 과목 (앱에 없는 과목은 null).
 *  학년·연도마다 이름이 조금씩 달라서(s_his / his / k_his …) 앞부분이 아니라 낱말로 본다. */
const SUBJECT_CODES: [RegExp, SubjectId | null, string][] = [
  [/^kor/, 'korean', '국어'],
  [/^math/, 'math', '수학'],
  [/^eng/, 'english', '영어'],
  [/(^|_)k?his/, 'history', '한국사'],
  [/(^|_)(soc|inte?_?soc)/, 'social', '통합사회'],
  [/(^|_)(sci|inte?_?sci)/, 'science', '통합과학'],
];

/** 파일 이름으로 모를 때 EBSi 화면의 버튼·줄 글자로 과목을 짐작한다 (북마크로 보낸 경우). */
const SUBJECT_WORDS: [RegExp, SubjectId, string][] = [
  [/한국사/, 'history', '한국사'],
  [/통합\s*사회/, 'social', '통합사회'],
  [/통합\s*과학/, 'science', '통합과학'],
  [/영어/, 'english', '영어'],
  [/국어/, 'korean', '국어'],
  [/수학/, 'math', '수학'],
];

export interface EbsiFile {
  url: string;
  /** YYYY-MM-DD */
  date?: string;
  level?: Level;
  /** 파일 이름의 과목 부분 (예: kor, s_soc) */
  code: string;
  subject: SubjectId | null;
  subjectLabel: string;
  docType: DocType | 'other';
  /** EBSi 화면의 링크 버튼 글자 (북마크로 보낸 경우) */
  label?: string;
  /** EBSi 화면에서 그 링크가 있던 줄의 글자 */
  row?: string;
}

export interface EbsiGroup {
  key: string;
  date?: string;
  level?: Level;
  subject: SubjectId | null;
  subjectLabel: string;
  question?: EbsiFile;
  /** 정답·해설·기타 (정답 읽기에 쓸 후보) */
  extras: EbsiFile[];
}

/** 시험지 출처 주소로 회차·과목 열쇠 (이미 가져온 시험지와 맞춰 보기) */
export function groupKeyOf(url: string | undefined): string | null {
  const f = url ? describeFile(url) : null;
  return f ? `${f.date ?? '?'}|${f.level ?? '?'}|${f.code}` : null;
}

export function describeFile(url: string, label?: string, row?: string): EbsiFile | null {
  if (!isEbsiPdfUrl(url)) return null;
  const path = new URL(url.trim()).pathname;
  const d = /\/(20\d{2})(\d{2})(\d{2})\//.exec(path);
  const g = /\/go([123])\//i.exec(path);
  const name = path.split('/').pop()!.toLowerCase().replace(/\.pdf$/, '');
  const parts = name.split('_');
  const docIdx = parts.findIndex((p) => p === 'mun' || p === 'hsj' || p === 'jd' || p === 'dap');
  const code = (docIdx > 0 ? parts.slice(0, docIdx) : parts.slice(0, 1)).filter((p) => !/^\d+$/.test(p)).join('_');
  const level = g ? (Number(g[1]) as Level) : undefined;
  // 통합사회·통합과학은 고1 시험에만 있다. 고2·3의 soc·sci는 사회·과학탐구라 이름만으로는 고르지 않는다.
  const byCode = SUBJECT_CODES.find(([re, id]) => re.test(code) && !((id === 'social' || id === 'science') && level != null && level !== 1));
  const sc = byCode ?? SUBJECT_WORDS.find(([re]) => re.test(`${label ?? ''} ${row ?? ''}`));
  const word = docIdx >= 0 ? parts[docIdx] : '';
  let docType: EbsiFile['docType'] = word === 'mun' ? 'question' : word === 'hsj' ? 'commentary' : word === 'jd' || word === 'dap' ? 'answer' : 'other';
  if (docType === 'other' && label) {
    if (/해설/.test(label)) docType = 'commentary';
    else if (/정답/.test(label)) docType = 'answer';
    else if (/문제/.test(label)) docType = 'question';
  }
  return {
    url: url.trim(),
    date: d ? `${d[1]}-${d[2]}-${d[3]}` : undefined,
    level,
    code,
    subject: sc ? sc[1] : null,
    subjectLabel: sc ? sc[2] : code || '알 수 없음',
    docType,
    label,
    row,
  };
}

/** 북마크가 보내는 묶음 형식 */
export interface EbsiBundle {
  v: 1;
  /** u: 주소, t: 링크 버튼 글자, r: 그 줄의 글자 (표시용) */
  items: { u: string; t?: string; r?: string }[];
}

/**
 * 붙여넣은 글에서 EBSi 원문 PDF 링크를 모두 찾는다.
 * - 북마크 묶음(JSON) / 전체 주소(https://wdown.ebsi.co.kr/…pdf) / EBSi 화면 속 경로('/20251014/go1/…pdf')
 */
export function extractFiles(text: string): EbsiFile[] {
  const out = new Map<string, EbsiFile>();
  const add = (u: string, t?: string, r?: string) => {
    const f = describeFile(u, t, r);
    if (f && !out.has(f.url)) out.set(f.url, f);
  };
  const j = text.indexOf('{"v":1');
  if (j >= 0) {
    try {
      const end = text.lastIndexOf('}');
      const b = JSON.parse(text.slice(j, end + 1)) as EbsiBundle;
      for (const it of b.items ?? []) add(it.u, it.t, it.r);
    } catch {
      // 묶음이 잘렸으면 아래의 주소 찾기로
    }
  }
  for (const m of text.matchAll(/https:\/\/wdown\.ebsi\.co\.kr\/[^\s"'<>)]+?\.pdf/gi)) add(m[0]);
  for (const m of text.matchAll(/['"](\/\d{8}\/[A-Za-z0-9_/-]+?\.pdf)['"]/g)) add(BASE + m[1]);
  return [...out.values()];
}

/** 같은 시행일·학년·과목끼리 묶는다. 문제지가 있는 묶음이 앞, 날짜 최신순. */
export function groupFiles(files: EbsiFile[]): EbsiGroup[] {
  const map = new Map<string, EbsiGroup>();
  for (const f of files) {
    const key = groupKeyOf(f.url)!;
    let g = map.get(key);
    if (!g) {
      g = { key, date: f.date, level: f.level, subject: f.subject, subjectLabel: f.subjectLabel, extras: [] };
      map.set(key, g);
    }
    if (f.docType === 'question' && !g.question) g.question = f;
    else g.extras.push(f);
  }
  return [...map.values()].sort((a, b) => Number(!a.question) - Number(!b.question) || (b.date ?? '').localeCompare(a.date ?? '') || a.subjectLabel.localeCompare(b.subjectLabel));
}

/** 회차 이름: "2026 6월 고1" (시행일 기준) */
export function groupTitle(g: Pick<EbsiGroup, 'date' | 'level'>): string {
  if (!g.date) return '날짜 모름';
  const [y, m] = g.date.split('-').map(Number);
  return `${y} ${m}월${g.level ? ` 고${g.level}` : ''}`;
}

/** 고3 시험은 시행 다음 해 학년도. 학년도 2027까지는 선택과목형 */
export function isElectiveEra(g: Pick<EbsiGroup, 'date' | 'level'>): boolean {
  if (g.level !== 3 || !g.date) return false;
  return Number(g.date.slice(0, 4)) + 1 <= 2027;
}
