/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages는 https://<user>.github.io/<repo>/ 아래에서 서비스되므로 배포 시 BASE_PATH=/ttay/ 로 빌드한다.
const base = process.env.BASE_PATH ?? '/';
const version = (process.env.GITHUB_SHA ?? '').slice(0, 7) || 'dev';

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png', 'favicon.svg'],
      manifest: {
        name: '기출타임',
        short_name: '기출타임',
        description: 'PDF 위에 Apple Pencil로 풀고, 문항별 시간배분을 점검하는 개인용 앱',
        lang: 'ko',
        display: 'standalone',
        orientation: 'any',
        background_color: '#f8f9fb',
        theme_color: '#f8f9fb',
        start_url: base,
        scope: base,
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2,bcmap,pfb,ttf,wasm,icc}'],
        // pdf.js 워커는 1MB를 넘으므로 프리캐시 한도를 늘린다.
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: `${base}index.html`,
        // 디자인 시안(public/design)은 앱이 아니라 그대로 연다.
        navigateFallbackDenylist: [/\/design\//],
        // OCR 파일(약 16MB)은 설치 때 받지 않는다. 스캔 PDF를 처음 등록할 때 받아서 캐시한다.
        globIgnores: ['tesseract/**', 'design/**'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith(`${base}tesseract/`),
            handler: 'CacheFirst',
            options: { cacheName: 'ocr-assets', expiration: { maxEntries: 20 } },
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
