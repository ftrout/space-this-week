// Records one real response per upstream source into test/fixtures/.
// Unit tests run against these files and never touch the network.
//
//   npm run fixtures:record            # all sources
//   npm run fixtures:record -- neows   # only sources whose id matches
//
// Uses NASA_API_KEY from the environment, else the one in .dev.vars, else
// DEMO_KEY (about 10 calls/hour). The key is scrubbed from everything written
// to disk and from everything printed.
//
// Re-recording changes the data the tests assert on (counts, closest object).
// Update the expected values in test/unit when you do, and update FIELDS.md
// if a shape changed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixturesDir = fileURLToPath(new URL('../test/fixtures/', import.meta.url));

/** Where the key came from is printed; the key itself never is. */
function nasaKey(): { key: string; from: string } {
  if (process.env.NASA_API_KEY) return { key: process.env.NASA_API_KEY, from: 'the environment' };
  const file = fileURLToPath(new URL('../.dev.vars', import.meta.url));
  if (existsSync(file)) {
    const line = readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .find((l) => /^\s*NASA_API_KEY\s*=/.test(l));
    const value = line
      ?.slice(line.indexOf('=') + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    if (value) return { key: value, from: '.dev.vars' };
  }
  return { key: 'DEMO_KEY', from: 'nowhere, so DEMO_KEY (about 10 calls an hour)' };
}
const { key, from: keyFrom } = nasaKey();

const day = (offset: number): string => {
  const d = new Date(Date.now() + offset * 86_400_000);
  return d.toISOString().slice(0, 10);
};
const today = day(0);

interface Target {
  id: string;
  file: string;
  /** A function is evaluated at record time, so it can read an earlier fixture. */
  url: string | (() => string);
  /** Saved byte for byte, not parsed as JSON (an image). */
  binary?: boolean;
  /** Saved as text without the JSON check (an XML feed). */
  text?: boolean;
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
    // One real photo, thumbnail size (about 7 KB), for the image-copy tests.
    id: 'epic-image',
    file: 'epic/sample-thumb.jpg',
    binary: true,
    url: () => {
      const list = JSON.parse(readFileSync(fixturesDir + 'epic/natural.json', 'utf8')) as {
        image: string;
        date: string;
      }[];
      const { image, date } = list[0]!;
      const day = date.slice(0, 10).replaceAll('-', '/');
      return `https://epic.gsfc.nasa.gov/archive/natural/${day}/thumbs/${image}.jpg`;
    },
  },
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
    // Observed, estimated and predicted Kp in one list: the 3-day forecast.
    id: 'swpc-forecast',
    file: 'swpc/planetary-k-index-forecast.json',
    url: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json',
  },
  {
    id: 'apod',
    file: 'apod/today.json',
    url: `https://api.nasa.gov/planetary/apod?api_key=${key}`,
  },
  {
    // A month in one call: the archive, and enough days to meet a video.
    id: 'apod-range',
    file: 'apod/range-30d.json',
    url: `https://api.nasa.gov/planetary/apod?start_date=${day(-29)}&end_date=${today}&api_key=${key}`,
  },
  {
    // The APOD site's own RSS feed. No key.
    id: 'apod-feed',
    file: 'apod/feed.xml',
    url: 'https://science.nasa.gov/feed/apod-basic/',
    text: true,
  },
  {
    // The space station's orbit from CelesTrak, as the classic two-line element set. No key.
    // CelesTrak asks for no more than one fetch per update of the data (about every 2 hours).
    id: 'celestrak-iss-tle',
    file: 'celestrak/iss.tle',
    url: 'https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE',
    text: true,
  },
  {
    // The same orbit as JSON (the OMM fields), which names every number.
    id: 'celestrak-iss-json',
    file: 'celestrak/iss.json',
    url: 'https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=JSON',
  },
];

const scrub = (text: string): string => {
  const out = text.replaceAll(/api_key=[A-Za-z0-9_-]+/g, 'api_key=SCRUBBED');
  return key === 'DEMO_KEY' ? out : out.replaceAll(key, 'SCRUBBED');
};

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
// A function url reads a fixture this run may rewrite, so it is not resolved early.
const callsNasaApi = (t: Target): boolean =>
  typeof t.url === 'string' && new URL(t.url).hostname === 'api.nasa.gov';
if (selected.some(callsNasaApi)) {
  console.log(`NASA key from ${keyFrom}`);
}

for (const t of selected) {
  try {
    const url = typeof t.url === 'function' ? t.url() : t.url;
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    const bytes = Buffer.from(await res.arrayBuffer());
    const body = t.binary ? '' : bytes.toString('utf8');
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.slice(0, 120)}`);
    const out = fixturesDir + t.file;
    mkdirSync(dirname(out), { recursive: true });
    if (t.binary) writeFileSync(out, bytes);
    else {
      if (!t.text) JSON.parse(body); // must be JSON, whatever the Content-Type claims
      writeFileSync(out, scrub(t.trim ? t.trim(body) : body));
    }
    manifest[t.file] = {
      url: scrub(url),
      recordedAt: new Date().toISOString(),
      status: res.status,
    };
    recorded++;
    console.log(`ok    ${t.id.padEnd(14)} ${(bytes.length / 1024).toFixed(1)} KB -> ${t.file}`);
  } catch (err) {
    failed++;
    console.error(`FAIL  ${t.id.padEnd(14)} ${scrub((err as Error).message)}`);
  }
}

if (recorded) {
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`\nupdated ${manifestPath}`);
}
process.exitCode = failed ? 1 : 0;
