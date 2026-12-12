// Records one real response per upstream source into test/fixtures/.
// Unit tests run against these files and never touch the network.
//
//   npm run fixtures:record            # all sources
//   npm run fixtures:record -- neows   # only sources whose id matches
//
// Uses NASA_API_KEY from the environment, or DEMO_KEY (about 10 calls/hour).
// The key is scrubbed from everything written to disk.
//
// Re-recording changes the data the tests assert on (counts, closest object).
// Update the expected values in test/unit when you do, and update FIELDS.md
// if a shape changed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const key = process.env.NASA_API_KEY ?? 'DEMO_KEY';
const fixturesDir = fileURLToPath(new URL('../test/fixtures/', import.meta.url));

const day = (offset: number): string => {
  const d = new Date(Date.now() + offset * 86_400_000);
  return d.toISOString().slice(0, 10);
};
const today = day(0);

interface Target {
  id: string;
  file: string;
  url: string;
  /** Optional shrink step for very large responses. Must keep the real shape. */
  trim?: (body: string) => string;
}

/**
 * The Sentry list is ~600 KB. Keep the first 40 rows plus every row for an
 * object in the recorded close-approach window, and fix up `count` to match.
 */
const trimSentry = (body: string): string => {
  const full = JSON.parse(body) as { count: number; data: { des: string }[] };
  const cad = JSON.parse(readFileSync(fixturesDir + 'cad/window.json', 'utf8')) as {
    data: string[][];
  };
  const inWindow = new Set(cad.data.map((row) => row[0]));
  const data = full.data.filter((row, i) => i < 40 || inWindow.has(row.des));
  return JSON.stringify({ ...full, count: data.length, data });
};

const targets: Target[] = [
  {
    id: 'neows',
    file: 'neows/feed.json',
    url: `https://api.nasa.gov/neo/rest/v1/feed?start_date=${today}&end_date=${day(6)}&api_key=${key}`,
  },
  {
    id: 'cad',
    file: 'cad/window.json',
    url: `https://ssd-api.jpl.nasa.gov/cad.api?date-min=${today}&date-max=${day(7)}&dist-max=0.5&diameter=true&fullname=true`,
  },
  {
    id: 'cad-pha',
    file: 'cad/window-pha.json',
    url: `https://ssd-api.jpl.nasa.gov/cad.api?date-min=${today}&date-max=${day(7)}&dist-max=0.5&pha=true`,
  },
  {
    id: 'sentry',
    file: 'sentry/summary-trimmed.json',
    url: 'https://ssd-api.jpl.nasa.gov/sentry.api',
    trim: trimSentry,
  },
  {
    id: 'eonet',
    file: 'eonet/events-open-30d.json',
    url: 'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30&limit=200',
  },
  { id: 'epic', file: 'epic/natural.json', url: 'https://epic.gsfc.nasa.gov/api/natural' },
  {
    id: 'donki-cme',
    file: 'donki/cme-7d.json',
    url: `https://api.nasa.gov/DONKI/CME?startDate=${day(-7)}&endDate=${today}&api_key=${key}`,
  },
  {
    id: 'swpc-kp',
    file: 'swpc/planetary-k-index.json',
    url: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json',
  },
  {
    id: 'apod',
    file: 'apod/today.json',
    url: `https://api.nasa.gov/planetary/apod?api_key=${key}`,
  },
];

const scrub = (text: string): string =>
  text.replaceAll(/api_key=[A-Za-z0-9_-]+/g, 'api_key=SCRUBBED');

const filter = process.argv.slice(2);
const selected = filter.length
  ? targets.filter((t) => filter.some((f) => t.id.includes(f)))
  : targets;

const manifestPath = fixturesDir + 'manifest.json';
type Manifest = Record<string, { url: string; recordedAt: string; status: number }>;
const manifest: Manifest = existsSync(manifestPath)
  ? (JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest)
  : {};
let recorded = 0;
let failed = 0;

for (const t of selected) {
  try {
    const res = await fetch(t.url, { signal: AbortSignal.timeout(30_000) });
    const body = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.slice(0, 120)}`);
    JSON.parse(body); // must be JSON, whatever the Content-Type claims
    const out = fixturesDir + t.file;
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, scrub(t.trim ? t.trim(body) : body));
    manifest[t.file] = {
      url: scrub(t.url),
      recordedAt: new Date().toISOString(),
      status: res.status,
    };
    recorded++;
    console.log(`ok    ${t.id.padEnd(10)} ${(body.length / 1024).toFixed(1)} KB -> ${t.file}`);
  } catch (err) {
    failed++;
    console.error(`FAIL  ${t.id.padEnd(10)} ${(err as Error).message}`);
  }
}

if (recorded) {
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`\nupdated ${manifestPath}`);
}
process.exitCode = failed ? 1 : 0;
