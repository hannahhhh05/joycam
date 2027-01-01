import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

// JOYCAM_BASE is "/joycam/" on GitHub Pages and "/" everywhere else.
export default defineConfig({
  base: process.env.JOYCAM_BASE ?? '/',
  plugins: [react(), tailwindcss()],
  // The shop runs in an opaque-origin iframe, so its assets are always cross-origin requests.
  server: { port: 5173, cors: { origin: '*' }, fs: { allow: ['..'] }, proxy: { '/api': 'http://127.0.0.1:8000', '/ws': { target: 'ws://127.0.0.1:8000', ws: true } } },
  preview: { port: 4317, cors: { origin: '*' } },
  worker: { format: 'es' },
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: { main: resolve(__dirname, 'index.html'), shop: resolve(__dirname, 'shop.html') } },
  },
});
