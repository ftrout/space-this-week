// Fills the LOCAL (simulated) KV namespace from the recorded fixtures, by
// running the real refresh jobs against them. No network.
//
//   node scripts/seed-local-kv.ts [--persist-to <dir>] [--now <ISO time>]
//
// Used by the browser tests, and handy for working offline: after seeding,
// `npm run dev` shows the fixture week. `--now` sets the "fetched at" time.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Deps, Env } from '../src/worker/env.ts';
import { runScheduled } from '../src/worker/jobs.ts';

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
/** The moment the fixtures were recorded. */
const now = arg('--now') ?? '2026-12-12T08:10:00.000Z';
const persistTo = arg('--persist-to');

const fixture = (path: string): string =>
  readFileSync(new URL(`../test/fixtures/${path}`, import.meta.url), 'utf8');

const store = new Map<string, string>();
const env: Env = {
  JPL_SSD_BASE: 'https://fixtures.invalid',
  STW_CACHE: {
    get: async (key) => (store.has(key) ? (JSON.parse(store.get(key)!) as unknown) : null),
    put: async (key, value) => void store.set(key, value),
  },
};
const deps: Deps = {
  now: () => new Date(now),
  fetch: async (input) => {
    const url = String(input);
    const body = url.includes('sentry.api')
      ? fixture('sentry/summary-trimmed.json')
      : url.includes('pha=true')
        ? fixture('cad/window-pha.json')
        : fixture('cad/window.json');
    return new Response(body);
  },
};

for (const job of ['job:sentry', 'job:asteroids']) {
  const result = await runScheduled(env, deps, Date.parse(now), job);
  if (!result.ok) throw new Error(`${job} failed: ${result.detail}`);
}

const dir = mkdtempSync(join(tmpdir(), 'stw-seed-'));
const file = join(dir, 'seed.json');
writeFileSync(file, JSON.stringify([...store].map(([key, value]) => ({ key, value }))));
try {
  // Run wrangler's entry script with this Node, so no shell is involved.
  const wrangler = fileURLToPath(
    new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url),
  );
  const args = [wrangler, 'kv', 'bulk', 'put', file, '--binding', 'STW_CACHE', '--local'];
  if (persistTo) args.push('--persist-to', persistTo);
  execFileSync(process.execPath, args, { stdio: 'inherit' });
  console.log(`Seeded ${store.size} keys (data as of ${now}).`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
