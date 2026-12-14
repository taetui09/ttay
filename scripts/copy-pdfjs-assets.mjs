// pdf.js의 CMap(한글 CID 글꼴용)·표준 글꼴·wasm·ICC 파일을 public/pdfjs/로 복사한다.
// 오프라인에서도 PWA 프리캐시로 동작하게 하기 위함. dev/build 전에 자동 실행된다.
import { cpSync, mkdirSync } from 'node:fs';

const src = new URL('../node_modules/pdfjs-dist/', import.meta.url);
const dst = new URL('../public/pdfjs/', import.meta.url);
mkdirSync(dst, { recursive: true });
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(new URL(dir, src), new URL(dir, dst), { recursive: true });
}
console.log('pdf.js assets copied to public/pdfjs/');
