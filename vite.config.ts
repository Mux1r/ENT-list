import { readFileSync } from 'fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, '.', '');
  return {
    base: '/ENT-list/', // 設定 GitHub Pages 的專案名稱路徑
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        manifest: {
          name: 'Patient List',
          short_name: 'Patient List',
          description: 'ENT Ward Patient Management',
          theme_color: '#1A6FA8',
          background_color: '#1A6FA8',
          display: 'standalone',
          start_url: '/ENT-list/',
          scope: '/ENT-list/',
          icons: [
            { src: '/ENT-list/icons/pwa-64x64.png',              sizes: '64x64',   type: 'image/png' },
            { src: '/ENT-list/icons/pwa-192x192.png',            sizes: '192x192', type: 'image/png' },
            { src: '/ENT-list/icons/pwa-512x512.png',            sizes: '512x512', type: 'image/png' },
            { src: '/ENT-list/icons/maskable-icon-512x512.png',  sizes: '512x512', type: 'image/png', purpose: 'maskable' },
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
