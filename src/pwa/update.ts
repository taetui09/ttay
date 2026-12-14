import { registerSW } from 'virtual:pwa-register';

let reg: ServiceWorkerRegistration | undefined;

/**
 * 서비스 워커 등록 + 업데이트 확인.
 * iOS Safari는 탭을 복원할 때 새로 탐색하지 않아 새 버전 확인이 늦어질 수 있으므로,
 * 화면이 다시 보일 때와 30분마다 직접 update()를 호출한다.
 * 새 워커가 제어권을 가져가면(autoUpdate) 한 번 새로고침한다.
 */
export function setupUpdates() {
  if (!('serviceWorker' in navigator)) return;
  registerSW({
    immediate: true,
    onRegisteredSW(_url, r) {
      reg = r;
      if (!r) return;
      const check = () => {
        if (navigator.onLine) r.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
      window.addEventListener('focus', check);
      setInterval(check, 30 * 60 * 1000);
    },
  });
  let reloaded = false;
  // 처음 설치될 때도 controllerchange가 온다. 그때는 이미 최신이므로 새로고침하지 않는다 (입력 중인 내용 보호).
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded || !hadController) return;
    reloaded = true;
    location.reload();
  });
}

/** 설정 화면의 [최신 버전으로 새로고침]: 서비스 워커와 앱 캐시만 지우고 다시 받는다. 시험지·기록(IndexedDB)은 그대로. */
export async function forceRefresh() {
  try {
    const regs = await navigator.serviceWorker?.getRegistrations?.();
    await Promise.all((regs ?? []).map((r) => r.unregister()));
    const keys = await caches.keys();
    // OCR 파일 캐시는 크고 버전과 무관하므로 남긴다.
    await Promise.all(keys.filter((k) => k !== 'ocr-assets').map((k) => caches.delete(k)));
  } finally {
    location.replace(location.pathname + '?v=' + Date.now());
  }
}

export function currentRegistration() {
  return reg;
}
