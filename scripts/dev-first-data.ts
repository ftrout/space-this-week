// Part of `npm run dev`. A fresh checkout has an empty local cache, and
// Wrangler does not fire cron triggers on its own, so the first page would
// say "no data yet". This waits for the local Worker and runs, once, the
// refresh job of every feature whose cache is empty. Only the list of
// eruptions needs a key (it falls back to DEMO_KEY for a first look).
export {};

const BASE = 'http://127.0.0.1:8787';
const tag = (text: string): void => console.log(`[first-data] ${text}`);

interface Feature {
  name: string;
  /** The API route that says whether the cache has data. */
  api: string;
  /** Jobs to run when it is empty, in order. */
  jobs: string[];
  note: string;
}
const FEATURES: Feature[] = [
  {
    name: 'asteroids',
    api: '/api/asteroids',
    jobs: ['sentry', 'asteroids'],
    note: '3 requests to JPL',
  },
  { name: 'Earth events', api: '/api/earth/events', jobs: ['eonet'], note: '1 request to EONET' },
  {
    name: 'Earth photos',
    api: '/api/earth/photos',
    jobs: ['epic'],
    note: 'the 6 newest photos from EPIC, about 1.5 MB',
  },
  { name: 'Kp index', api: '/api/space-weather/kp', jobs: ['kp'], note: '2 requests to NOAA' },
  {
    name: 'eruptions on the Sun',
    api: '/api/space-weather/eruptions',
    jobs: ['cme'],
    note: '1 request to NASA DONKI, with the key in .dev.vars or DEMO_KEY',
  },
  {
    name: 'picture of the day',
    api: '/api/apod',
    jobs: ['apod'],
    note: "1 request to NASA's picture-of-the-day feed",
  },
  {
    name: 'space station orbit',
    api: '/api/iss',
    jobs: ['iss'],
    note: '1 request to CelesTrak (which refuses a repeat within 2 hours)',
  },
];

/** `undefined` when the Worker is not up, `null` when up but empty. */
async function fetchedAt(api: string): Promise<string | null | undefined> {
  try {
    const body = (await (await fetch(BASE + api)).json()) as {
      ok: boolean;
      payload?: { fetchedAt: string };
    };
    return body.ok ? (body.payload?.fetchedAt ?? null) : null;
  } catch {
    return undefined;
  }
}

let up = (await fetchedAt(FEATURES[0]!.api)) !== undefined;
for (let i = 0; !up && i < 120; i++) {
  await new Promise((done) => setTimeout(done, 500));
  up = (await fetchedAt(FEATURES[0]!.api)) !== undefined;
}

if (!up) {
  tag('The local Worker did not start within a minute. Check the [api] output above.');
} else {
  let failed = false;
  for (const feature of FEATURES) {
    const have = await fetchedAt(feature.api);
    if (have) {
      tag(`Local cache has ${feature.name} as of ${have}.`);
      continue;
    }
    tag(`No ${feature.name} in the local cache. Fetching (${feature.note})...`);
    for (const job of feature.jobs) {
      await fetch(`${BASE}/cdn-cgi/handler/scheduled?cron=job:${job}`).catch(() => undefined);
    }
    if (!(await fetchedAt(feature.api))) {
      failed = true;
      tag(
        `That refresh did not succeed (see the [api] lines above). The site will say so, calmly. ` +
          `Try again with: npm run cron -- ${feature.jobs.at(-1)}`,
      );
    }
  }
  tag(
    failed
      ? 'Open http://localhost:5173'
      : 'Ready. Open http://localhost:5173 (refresh any time with: npm run cron -- <job>)',
  );
}
