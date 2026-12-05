import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // API běží zvlášť; přes proxy je pro prohlížeč na stejné adrese (cookie, žádné CORS) – stejně jako v produkci za Caddy.
    proxy: { '/api': 'http://localhost:3000', '/health': 'http://localhost:3000' },
  },
  preview: { port: 5173, proxy: { '/api': 'http://localhost:3000', '/health': 'http://localhost:3000' } },
  build: { outDir: 'dist', sourcemap: true, target: ['safari16', 'chrome110'], chunkSizeWarningLimit: 800 },
});
