// pdf.js 텍스트 항목 → 엔진용 정규화 항목. 앱과 픽스처 추출 스크립트가 같이 쓴다 (import 없음).

export interface RawTextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

export interface ViewportLike {
  width: number;
  height: number;
  convertToViewportPoint(x: number, y: number): number[];
}

export function normalizeTextItems(items: RawTextItem[], vp: ViewportLike) {
  const out: { str: string; x: number; y: number; w: number; h: number }[] = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const [x, base] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
    const size = it.height || Math.hypot(it.transform[2], it.transform[3]);
    const r = (v: number) => Math.round(v * 1e5) / 1e5;
    out.push({
      str: it.str,
      x: r(x / vp.width),
      y: r((base - size) / vp.height),
      w: r(it.width / vp.width),
      h: r(size / vp.height),
    });
  }
  return out;
}
