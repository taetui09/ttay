// 응시 중 화면 꺼짐 방지 (SPEC 3-3). 지원하지 않는 기기에서는 조용히 넘어간다.
import { useEffect } from 'react';

type Sentinel = { released: boolean; release: () => Promise<void> };
let sentinel: Sentinel | null = null;
let holders = 0;

async function acquire() {
  const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Sentinel> } }).wakeLock;
  if (!wl || document.visibilityState !== 'visible') return;
  if (sentinel && !sentinel.released) return;
  try {
    sentinel = await wl.request('screen');
  } catch {
    /* 사용자 동작이 없거나 미지원 */
  }
}

/** active면 마운트된 동안 Wake Lock을 유지한다. request()는 버튼 탭 직후 부르면 더 확실하다. */
export function useWakeLock(active = false) {
  useEffect(() => {
    if (!active) return;
    holders++;
    acquire();
    const onVis = () => {
      if (document.visibilityState === 'visible') acquire();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      if (--holders === 0) {
        sentinel?.release().catch(() => {});
        sentinel = null;
      }
    };
  }, [active]);
  return { request: acquire };
}
