import { readFileSync } from 'fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, '.', '');
  return {
    base: '/vitas/', // 設定 GitHub Pages 的專案名稱路徑
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['splash.webp'],
        workbox: {
          // PDF 引擎不預先下載；開過一次臨床指引後就留著，離線也能看
          runtimeCaching: [{
            urlPattern: /\/assets\/pdf\.worker.*\.mjs$/,
            handler: 'CacheFirst',
            options: { cacheName: 'pdf-engine', expiration: { maxEntries: 2 } },
          }],
        },
        manifest: {
          name: 'Vitas 查房病患追蹤',
          short_name: 'Vitas 查房',
          description: 'Ward Round Patient Management',
          theme_color: '#8b9d83',
          background_color: '#faf7f2',
          display: 'standalone',
          start_url: '/vitas/',
          scope: '/vitas/',
          icons: [
            { src: '/vitas/icons/pwa-64x64.png?v=2',              sizes: '64x64',   type: 'image/png' },
            { src: '/vitas/icons/pwa-192x192.png?v=2',            sizes: '192x192', type: 'image/png' },
            { src: '/vitas/icons/pwa-512x512.png?v=2',            sizes: '512x512', type: 'image/png' },
            { src: '/vitas/icons/maskable-icon-512x512.png?v=2',  sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
      }),
    ],
    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
      // 版本號只在 package.json 維護一份：大改動升 x、功能升 y、修正升 z
      __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8')).version),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
