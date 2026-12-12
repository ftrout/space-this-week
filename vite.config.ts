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
    rollupOptions: {
      input: {
        home: resolve(root, 'index.html'),
        asteroids: resolve(root, 'asteroids/index.html'),
        notFound: resolve(root, '404.html'),
      },
    },
  },
  server: {
    port: 5173,
    // In dev, Vite serves the frontend and `wrangler dev` serves the API.
    proxy: { '/api': 'http://127.0.0.1:8787' },
  },
});
