import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base, so one build works at a domain root and in a subfolder (GitHub Pages, Azure).
  base: './',
  plugins: [react()],
  worker: { format: 'es' },
});
