import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { requestPersistentStorage } from './db/db';
import { setupUpdates } from './pwa/update';
import './styles.css';

// iOS Safari는 viewport의 user-scalable=no를 무시하므로 핀치 확대 제스처를 직접 막는다.
for (const t of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
}
// 길게 누르기 메뉴
document.addEventListener('contextmenu', (e) => e.preventDefault());

setupUpdates();
void import('./sync/sync').then((m) => m.setupSync());
requestPersistentStorage();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
