// Fails the build when a page's JavaScript goes over the budget.
// Budget: 250 KB gzipped per page, not counting three.js (which is split into
// its own chunk in vite.config.ts and loaded after the headline is on screen).
// We count every script a page can load, including lazy chunks, so the real
// first-load figure is always lower than the number checked here.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGET_KB = 250;
const dist = resolve(import.meta.dirname, '..', 'dist');
const assets = join(dist, 'assets');

if (!existsSync(assets)) {
  console.error('dist/ not found. Run `npm run build` first.');
  process.exit(1);
}

const chunkNames = readdirSync(assets).filter((name) => name.endsWith('.js'));
const chunkSource = new Map(chunkNames.map((name) => [name, readFileSync(join(assets, name))]));
const gzipKb = (name: string): number => gzipSync(chunkSource.get(name)!).byteLength / 1024;
const isThree = (name: string): boolean => /^three[-.]/.test(name);

/** Chunk file names mentioned in a piece of HTML or JavaScript. */
function mentioned(text: string): string[] {
  return chunkNames.filter((name) => text.includes(name));
}

function htmlFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'assets' ? [] : htmlFiles(path);
    return entry.name.endsWith('.html') ? [path] : [];
  });
}

let failed = false;
for (const file of htmlFiles(dist)) {
  const firstLoad = new Set(mentioned(readFileSync(file, 'utf8')));
  const all = new Set(firstLoad);
  const queue = [...firstLoad];
  for (let name = queue.pop(); name; name = queue.pop()) {
    for (const next of mentioned(chunkSource.get(name)!.toString('utf8'))) {
      if (!all.has(next)) {
        all.add(next);
        queue.push(next);
      }
    }
  }
  const sum = (names: Iterable<string>): number =>
    [...names].filter((name) => !isThree(name)).reduce((total, name) => total + gzipKb(name), 0);
  const three = [...all].filter(isThree).reduce((total, name) => total + gzipKb(name), 0);
  const total = sum(all);
  const ok = total <= BUDGET_KB;
  failed ||= !ok;
  const page = '/' + file.slice(dist.length + 1).replaceAll('\\', '/');
  console.log(
    `${ok ? 'ok  ' : 'OVER'} ${page.padEnd(24)} first load ${sum(firstLoad).toFixed(1)} KB, ` +
      `with lazy chunks ${total.toFixed(1)} KB of ${BUDGET_KB} KB` +
      (three ? ` (three.js, not counted: ${three.toFixed(1)} KB)` : ''),
  );
}

if (failed) {
  console.error(`\nA page is over the ${BUDGET_KB} KB gzipped JavaScript budget.`);
  process.exit(1);
}
