// 실제 시험지 PDF → detectRegions 테스트 픽스처(JSON).
// 저장소가 공개이므로 시험 본문은 같은 길이의 '■'로 가리고, 인식에 쓰이는 글자만 남긴다.
// 사용: node scripts/make-fixture.mjs <pdf> <out.json>
import { readFileSync, writeFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { normalizeTextItems } from '../src/pdf/textItems.ts';

const [, , src, dst] = process.argv;
const root = new URL('../node_modules/pdfjs-dist/', import.meta.url).pathname;
const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(src)), cMapUrl: root + 'cmaps/', cMapPacked: true, standardFontDataUrl: root + 'standard_fonts/' }).promise;

// 인식에 쓰이는 낱말(선택과목 이름, 문항 형식, 저작권 줄 표시)만 그 낱말 자체를 남긴다.
// 줄 전체를 남기면 '포기하고'처럼 낱말을 품은 본문 문장이 그대로 새어 나간다.
const KEEP = /화법과\s*작문|언어와\s*매체|확률과\s*통계|미적분|기하|지선다형|단답형|저작권/gu;
// 숫자·괄호·문장부호·'점'만 남기고 가린다. 한글은 '가', 그 밖의 글자는 '■' (한글 여부가 제목 판별에 쓰임)
const mask = (s) => s.replace(/[^\d\s.\[\]()～~∼\-–점?,:]/gu, (c) => (/[가-힣]/.test(c) ? '가' : '■'));
const redact = (s) => {
  let out = '';
  let last = 0;
  for (const m of s.matchAll(KEEP)) {
    out += mask(s.slice(last, m.index)) + m[0];
    last = m.index + m[0].length;
  }
  return out + mask(s.slice(last));
};

const pages = [];
for (let i = 1; i <= doc.numPages; i++) {
  const page = await doc.getPage(i);
  const vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent();
  const items = normalizeTextItems(tc.items.filter((it) => 'str' in it), vp).map((it) => ({ ...it, str: redact(it.str) }));
  pages.push({ page: i - 1, aspect: Math.round((vp.height / vp.width) * 1e4) / 1e4, items });
}
writeFileSync(dst, JSON.stringify({ pages }));
console.log(`${dst}: ${pages.length} pages, ${pages.reduce((a, p) => a + p.items.length, 0)} items`);
