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
import type { Deps, Env, KvLike } from '../src/worker/env.ts';
import { runScheduled } from '../src/worker/jobs.ts';

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
/** The moment the fixtures were recorded. */
const now = arg('--now') ?? '2026-12-12T08:10:00.000Z';
/**
 * The Kp fixtures were recorded later the same day and hold measurements up
 * to then, so the space weather jobs run at that moment instead. So does the
 * picture feed, recorded that evening.
 */
const spaceNow = arg('--space-now') ?? '2026-12-12T19:40:00.000Z';
let clock = now;
const persistTo = arg('--persist-to');

const fixtureBytes = (path: string): Buffer =>
  readFileSync(new URL(`../test/fixtures/${path}`, import.meta.url));
const fixture = (path: string): string => fixtureBytes(path).toString('utf8');

/** JSON values as strings, photos as bytes. */
const store = new Map<string, string | ArrayBuffer>();
const kv = {
  get: async (key: string, type: 'json' | 'arrayBuffer') => {
    const value = store.get(key);
    if (value === undefined) return null;
    if (type === 'arrayBuffer') return typeof value === 'string' ? null : value;
    return typeof value === 'string' ? (JSON.parse(value) as unknown) : null;
  },
  put: async (key: string, value: string | ArrayBuffer) => void store.set(key, value),
  delete: async (key: string) => void store.delete(key),
} as KvLike;
const env: Env = {
  JPL_SSD_BASE: 'https://jpl.fixtures.invalid',
  EONET_BASE: 'https://eonet.fixtures.invalid',
  EPIC_BASE: 'https://epic.fixtures.invalid',
  SWPC_BASE: 'https://swpc.fixtures.invalid',
  NASA_API_BASE: 'https://nasa-api.fixtures.invalid',
  NASA_SCIENCE_BASE: 'https://nasa-science.fixtures.invalid',
  CELESTRAK_BASE: 'https://celestrak.fixtures.invalid',
  STW_CACHE: kv,
};
const deps: Deps = {
  now: () => new Date(clock),
  sleep: async () => {},
  fetch: async (input) => {
    const url = String(input);
    // Every stored photo is the same small recorded thumbnail.
    if (url.includes('/archive/natural/')) {
      return new Response(new Uint8Array(fixtureBytes('epic/sample-thumb.jpg')));
    }
    const body = url.includes('sentry.api')
      ? fixture('sentry/summary-trimmed.json')
      : url.includes('pha=true')
        ? fixture('cad/window-pha.json')
        : url.includes('cad.api')
          ? fixture('cad/window.json')
          : url.includes('/api/v3/events')
            ? fixture('eonet/events-open-30d.json')
            : url.includes('/api/natural')
              ? fixture('epic/natural.json')
              : url.includes('k-index-forecast')
                ? fixture('swpc/planetary-k-index-forecast.json')
                : url.includes('planetary-k-index')
                  ? fixture('swpc/planetary-k-index.json')
                  : url.includes('/DONKI/CME')
                    ? fixture('donki/cme-7d.json')
                    : url.includes('/feed/apod-basic/')
                      ? fixture('apod/feed.xml')
                      : url.includes('gp.php')
                        ? fixture('celestrak/iss.json')
                        : null;
    if (body === null) throw new Error(`no fixture for ${url}`);
    return new Response(body);
  },
};

// The photo job copies a few photos per run: three runs hold the whole recorded day.
for (const job of ['sentry', 'asteroids', 'eonet', 'epic', 'epic', 'epic']) {
  const result = await runScheduled(env, deps, Date.parse(now), `job:${job}`);
  if (!result.ok) throw new Error(`${job} failed: ${result.detail}`);
}
clock = spaceNow;
for (const job of ['kp', 'cme', 'apod', 'iss']) {
  const result = await runScheduled(env, deps, Date.parse(spaceNow), `job:${job}`);
  if (!result.ok) throw new Error(`${job} failed: ${result.detail}`);
}

const dir = mkdtempSync(join(tmpdir(), 'stw-seed-'));
const file = join(dir, 'seed.json');
writeFileSync(
  file,
  JSON.stringify(
    [...store].map(([key, value]) =>
      typeof value === 'string'
        ? { key, value }
        : { key, value: Buffer.from(value).toString('base64'), base64: true },
    ),
  ),
);
try {
  // Run wrangler's entry script with this Node, so no shell is involved.
  const wrangler = fileURLToPath(
    new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url),
  );
  const args = [wrangler, 'kv', 'bulk', 'put', file, '--binding', 'STW_CACHE', '--local'];
  if (persistTo) args.push('--persist-to', persistTo);
  execFileSync(process.execPath, args, { stdio: 'inherit' });
  console.log(`Seeded ${store.size} keys (data as of ${now}; space weather as of ${spaceNow}).`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
