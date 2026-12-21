import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const root = resolve(import.meta.dirname, 'src/web');

/**
 * In production Cloudflare serves /asteroids from asteroids/index.html
 * (`html_handling: "drop-trailing-slash"` in wrangler.jsonc). This makes the
 * Vite dev server answer the same addresses, so links behave the same in dev.
 */
function cleanUrls(): Plugin {
  return {
    name: 'stw-clean-urls',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const [path = '', query] = (req.url ?? '').split('?');
        const isPage = /^\/[\w-]+(\/[\w-]+)*$/.test(path);
        if (isPage && existsSync(resolve(root, `.${path}`, 'index.html'))) {
          req.url = `${path}/index.html${query ? `?${query}` : ''}`;
        }
        next();
      });
    },
  };
}

// Multi-page build: one HTML entry per route, no client-side router.
// Add a route by adding its index.html here, with its canonical address in the page's head and
// in public/sitemap.xml (test/unit/web.test.ts checks both).
export default defineConfig({
  root,
  // Unknown addresses are a 404, not the home page.
  appType: 'mpa',
  plugins: [cleanUrls()],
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
        earth: resolve(root, 'earth/index.html'),
        spaceWeather: resolve(root, 'space-weather/index.html'),
        apod: resolve(root, 'apod/index.html'),
        iss: resolve(root, 'iss/index.html'),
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
