// dev/build 전에 자동 실행. 외부 CDN 없이 우리 사이트에서 직접 서비스할 파일들을 public/으로 복사한다.
// - pdf.js: CMap(한글 CID 글꼴용)·표준 글꼴·wasm·ICC → public/pdfjs/ (PWA 프리캐시, 오프라인 동작)
// - tesseract.js: 워커·코어(wasm)·한국어/영어 학습 데이터 → public/tesseract/
//   (스캔 PDF를 처음 등록할 때만 내려받고 캐시한다. 프리캐시하지 않음)
import { cpSync, mkdirSync } from 'node:fs';

const nm = (p) => new URL(`../node_modules/${p}`, import.meta.url);
const pub = (p) => new URL(`../public/${p}`, import.meta.url);

mkdirSync(pub('pdfjs/'), { recursive: true });
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(nm(`pdfjs-dist/${dir}`), pub(`pdfjs/${dir}`), { recursive: true });
}

mkdirSync(pub('tesseract/core/'), { recursive: true });
mkdirSync(pub('tesseract/lang/'), { recursive: true });
cpSync(nm('tesseract.js/dist/worker.min.js'), pub('tesseract/worker.min.js'));
for (const v of ['', '-simd', '-relaxedsimd']) {
  const f = `tesseract-core${v}-lstm.wasm.js`;
  cpSync(nm(`tesseract.js-core/${f}`), pub(`tesseract/core/${f}`));
}
for (const lang of ['kor', 'eng']) {
  cpSync(nm(`@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`), pub(`tesseract/lang/${lang}.traineddata.gz`));
}
console.log('vendor assets copied to public/pdfjs, public/tesseract');
