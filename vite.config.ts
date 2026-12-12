import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const root = resolve(import.meta.dirname, 'src/web');

// Multi-page build: one HTML entry per route, no client-side router.
// Add a route by adding its index.html here.
export default defineConfig({
  root,
  publicDir: resolve(root, 'public'),
  build: {
    outDir: resolve(import.meta.dirname, 'dist'),
    emptyOutDir: true,
    target: 'es2022',
    // three.js alone is about 560 kB minified (137 kB gzipped) and loads lazily.
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      input: {
        home: resolve(root, 'index.html'),
        asteroids: resolve(root, 'asteroids/index.html'),
        notFound: resolve(root, '404.html'),
      },
      output: {
        // three.js gets its own chunk: it changes rarely, so it stays cached across
        // deploys, and scripts/check-size.ts can leave it out of the JS budget.
        manualChunks: (id) => (/node_modules[\\/]three[\\/]/.test(id) ? 'three' : undefined),
      },
    },
  },
  server: {
    port: 5173,
    // In dev, Vite serves the frontend and `wrangler dev` serves the API.
    proxy: { '/api': 'http://127.0.0.1:8787' },
  },
});
