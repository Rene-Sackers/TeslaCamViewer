import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { contentSecurityPolicy } from './csp.ts';

const BACKGROUND = '#16171d';

export default defineConfig({
  // Relative base, so one build works at a domain root and in a subfolder (GitHub Pages, Azure).
  base: './',
  plugins: [
    react(),
    contentSecurityPolicy(),
    VitePWA({
      // Updates wait for the user, so the page never reloads during playback.
      registerType: 'prompt',
      includeManifestIcons: false,
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
      manifest: {
        name: 'TeslaCam Viewer',
        short_name: 'TeslaCam',
        description: 'Watch Tesla dashcam and Sentry clips in your browser. Nothing is uploaded.',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        theme_color: BACKGROUND,
        background_color: BACKGROUND,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  worker: { format: 'es' },
});
