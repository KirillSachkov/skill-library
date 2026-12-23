import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// npm run dev works with a panel started as: SKL_PANEL_KEY=dev skl ui --port 4190 --no-open
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: '../web', emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  server: { proxy: { '/api': { target: 'http://127.0.0.1:4190', headers: { origin: 'http://127.0.0.1:4190', host: '127.0.0.1:4190' } } } },
});
