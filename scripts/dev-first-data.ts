// Part of `npm run dev`. A fresh checkout has an empty local cache, and
// Wrangler does not fire cron triggers on its own, so the first page would
// say "no data yet". This waits for the local Worker and, only if the cache
// is empty, runs the asteroid refresh jobs once (JPL's APIs need no key).
export {};

const BASE = 'http://127.0.0.1:8787';
const tag = (text: string): void => console.log(`[first-data] ${text}`);

async function cached(): Promise<{ up: boolean; fetchedAt?: string }> {
  try {
    const body = (await (await fetch(`${BASE}/api/asteroids`)).json()) as {
      ok: boolean;
      payload?: { fetchedAt: string };
    };
    return { up: true, fetchedAt: body.ok ? body.payload?.fetchedAt : undefined };
  } catch {
    return { up: false };
  }
}

let state = await cached();
for (let i = 0; !state.up && i < 120; i++) {
  await new Promise((done) => setTimeout(done, 500));
  state = await cached();
}

if (!state.up) {
  tag('The local Worker did not start within a minute. Check the [api] output above.');
} else if (state.fetchedAt) {
  tag(`Local cache has asteroid data as of ${state.fetchedAt}.`);
  tag('Refresh it any time with: npm run cron -- asteroids');
} else {
  tag('Local cache is empty. Fetching this week from JPL (3 requests, no key needed)...');
  for (const job of ['sentry', 'asteroids']) {
    await fetch(`${BASE}/cdn-cgi/handler/scheduled?cron=job:${job}`).catch(() => undefined);
  }
  const after = await cached();
  tag(
    after.fetchedAt
      ? 'Done. Open http://localhost:5173'
      : 'The refresh did not succeed (see the [api] lines above). The site will say so, calmly. ' +
          'Try again with: npm run cron -- asteroids',
  );
}
