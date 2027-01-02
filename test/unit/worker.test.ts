import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AsteroidsEnvelopeSchema,
  KV_KEYS,
  type ApiResponse,
  type AsteroidsData,
  type SummaryData,
} from '../../src/shared/types.ts';
import { runScheduled } from '../../src/worker/jobs.ts';
import { IDLE_SLOTS, idleIndex } from '../../src/worker/schedule.ts';
import { clearMemo } from '../../src/worker/kv.ts';
import { handleApi } from '../../src/worker/routes.ts';
import {
  CRON,
  EONET,
  EPIC,
  fakeDeps,
  fakeEnv,
  get,
  JPL,
  NASA_API,
  NASA_SCIENCE,
  SWPC,
  type Reply,
} from './fake-worker.ts';
import { FIXTURE_NOW, fixtureBytes, fixtureText, SPACE_NOW } from './fixtures.ts';

const BASE = JPL;

const good: Record<string, Reply> = {
  'cad.api': { body: fixtureText('cad/window.json') },
  'pha=true': { body: fixtureText('cad/window-pha.json') },
  'sentry.api': { body: fixtureText('sentry/summary-trimmed.json') },
  [EONET]: { body: fixtureText('eonet/events-open-30d.json') },
  [`${EPIC}/api/natural`]: { body: fixtureText('epic/natural.json') },
  [`${EPIC}/archive`]: { body: fixtureBytes('epic/sample-thumb.jpg') },
  [`${SWPC}/products/noaa-planetary-k-index.json`]: {
    body: fixtureText('swpc/planetary-k-index.json'),
  },
  [`${SWPC}/products/noaa-planetary-k-index-forecast.json`]: {
    body: fixtureText('swpc/planetary-k-index-forecast.json'),
  },
  [NASA_API]: { body: fixtureText('donki/cme-7d.json') },
  [NASA_SCIENCE]: { body: fixtureText('apod/feed.xml') },
};
const ASTEROID_SLOT = Date.parse('2026-12-12T03:00:00Z');
const IDLE_SLOT = Date.parse('2026-12-12T00:40:00Z');

beforeEach(() => {
  clearMemo();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('asteroid refresh', () => {
  it('fetches the 7-day window from JPL and stores a valid envelope', async () => {
    const { env, store } = fakeEnv();
    const { deps, calls } = fakeDeps(good);

    const result = await runScheduled(env, deps, ASTEROID_SLOT, CRON);
    expect(result).toMatchObject({ job: 'asteroids', ok: true });

    expect(calls).toHaveLength(2);
    expect(calls[0]).toBe(
      `${BASE}/cad.api?date-min=2026-12-12&date-max=2026-12-19&dist-max=0.5&diameter=true&fullname=true`,
    );
    expect(calls[1]).toBe(
      `${BASE}/cad.api?date-min=2026-12-12&date-max=2026-12-19&dist-max=0.5&pha=true`,
    );

    const envelope = AsteroidsEnvelopeSchema.parse(JSON.parse(store.get(KV_KEYS.asteroids)!));
    expect(envelope.fetchedAt).toBe(FIXTURE_NOW);
    expect(envelope.staleAfter).toBe('2026-12-12T14:40:00.000Z'); // 2 x 3 h + 30 min later
    expect(envelope.source.map((s) => s.credit)).toEqual(['NASA/JPL-Caltech']);
    expect(envelope.data.flybys).toHaveLength(73);
    expect(envelope.data.windowStart).toBe('2026-12-12T00:00:00.000Z');
    expect(envelope.data.windowEnd).toBe('2026-12-19T00:00:00.000Z');
  });

  it('writes the home-page summary with the headline', async () => {
    const { env, store } = fakeEnv();
    await runScheduled(env, fakeDeps(good).deps, ASTEROID_SLOT, CRON);
    const summary = JSON.parse(store.get(KV_KEYS.summary)!) as SummaryData;
    expect(summary.asteroids?.headline).toMatch(/^73 asteroids pass Earth this week\./);
    expect(summary.asteroids?.fetchedAt).toBe(FIXTURE_NOW);
  });

  it('uses the Sentry list from KV when it is there', async () => {
    const { env, store } = fakeEnv();
    const { deps } = fakeDeps(good);
    await runScheduled(env, deps, 0, 'job:sentry');
    await runScheduled(env, deps, ASTEROID_SLOT, CRON);
    const envelope = AsteroidsEnvelopeSchema.parse(JSON.parse(store.get(KV_KEYS.asteroids)!));
    expect(envelope.data.flybys.find((f) => f.id === '2026 XT4')?.sentry).toBe(true);
    expect(envelope.source.map((s) => s.name)).toContain('JPL Sentry: Earth Impact Monitoring');
  });

  it.each<[string, Record<string, Reply>]>([
    [
      'upstream is down (503)',
      { ...good, 'cad.api': { status: 503, body: 'upstream connect error' } },
    ],
    [
      'the request times out',
      { ...good, 'cad.api': new DOMException('timed out', 'TimeoutError') },
    ],
    ['the body is not JSON', { ...good, 'cad.api': { body: '<html>Maintenance</html>' } }],
    ['the shape changed', { ...good, 'cad.api': { body: '{"results":[]}' } }],
    [
      'the week comes back empty',
      {
        ...good,
        'cad.api': {
          body: '{"signature":{"source":"NASA/JPL SBDB Close Approach Data API","version":"1.5"},"count":0}',
        },
      },
    ],
    ['only the hazardous query fails', { ...good, 'pha=true': { status: 500, body: '' } }],
  ])('keeps the last good data when %s', async (_label, replies) => {
    const { env, store } = fakeEnv();
    await runScheduled(env, fakeDeps(good).deps, ASTEROID_SLOT, CRON);
    const before = new Map(store);

    const later = fakeDeps(replies, '2026-12-12T11:00:00.000Z');
    const result = await runScheduled(env, later.deps, Date.parse('2026-12-12T06:00:00Z'), CRON);

    expect(result.ok).toBe(false);
    expect(store).toEqual(before);
    const { body } = await get<ApiResponse<AsteroidsData>>(env, '/api/asteroids');
    expect(body.ok && body.payload.fetchedAt).toBe(FIXTURE_NOW);
    expect(console.error).toHaveBeenCalled();
  });

  it('writes nothing when the very first refresh fails', async () => {
    const { env, store } = fakeEnv();
    const { deps } = fakeDeps({ ...good, 'cad.api': { status: 503, body: '' } });
    await runScheduled(env, deps, ASTEROID_SLOT, CRON);
    expect(store.size).toBe(0);
  });
});

describe('scheduling', () => {
  it('fills an empty cache on idle slots, one job per run', async () => {
    const { env, store } = fakeEnv();
    const { deps, calls } = fakeDeps(good, SPACE_NOW);
    // Slots no job owns.
    const idle = ['00:40', '01:00', '01:30', '01:40', '01:50', '02:00', '02:50', '03:30'].map((t) =>
      Date.parse(`2026-12-12T${t}:00Z`),
    );
    const ran: (string | null)[] = [];
    for (const slot of idle) {
      const result = await runScheduled(env, deps, slot, CRON);
      expect(result.ok, result.detail).toBe(true);
      ran.push(result.job);
      if (ran.length === 1) expect(calls).toHaveLength(1);
      clearMemo();
    }
    expect(ran).toEqual(['sentry', 'asteroids', 'eonet', 'epic', 'kp', 'cme', 'apod', null]);
    // 1 Sentry + 2 asteroid + 1 EONET + 1 EPIC list + 6 photos + 2 Kp + 1 eruption list
    // + 1 picture feed.
    expect(calls).toHaveLength(15);
    expect([...store.keys()].sort()).toEqual(
      [
        KV_KEYS.asteroids,
        KV_KEYS.sentry,
        KV_KEYS.summary,
        KV_KEYS.earthEvents,
        KV_KEYS.earthPhotos,
        KV_KEYS.spaceWeatherKp,
        KV_KEYS.spaceWeatherCme,
        KV_KEYS.apod,
      ].sort(),
    );
  });

  it('tries a job that keeps failing on its own turn only, without holding up the others', async () => {
    const { env, store } = fakeEnv();
    // DONKI refuses every call, as it does DEMO_KEY once its hourly quota is spent.
    const { deps, calls } = fakeDeps({ ...good, [NASA_API]: { status: 429, body: '' } }, SPACE_NOW);
    let ran = 0;
    for (const slot of IDLE_SLOTS) {
      const at = Date.parse('2026-12-12T00:00:00Z') + slot * 10 * 60_000;
      if ((await runScheduled(env, deps, at, CRON)).job !== null) ran += 1;
      clearMemo();
    }
    // Every other job filled in, each on its first try.
    expect(store.has(KV_KEYS.spaceWeatherCme)).toBe(false);
    for (const key of [KV_KEYS.sentry, KV_KEYS.asteroids, KV_KEYS.earthEvents, KV_KEYS.apod]) {
      expect(store.has(key), key).toBe(true);
    }
    // A day of idle slots gives the failing job at most 9 tries, not one per idle slot.
    const donki = calls.filter((url) => url.startsWith(NASA_API)).length;
    expect(IDLE_SLOTS.length).toBe(59);
    expect(donki).toBeGreaterThan(0);
    expect(donki).toBeLessThanOrEqual(Math.ceil(IDLE_SLOTS.length / 7));
    expect(ran).toBe(6 + donki);
  });

  it('recovers stale eonet data on its idle-slot turn, and skips it while fresh (AC-5)', async () => {
    const eonetIdle = IDLE_SLOTS.find((slot) => (idleIndex(slot) ?? 0) % 7 === 2)!;
    const at = Date.parse('2026-12-12T00:00:00Z') + eonetIdle * 10 * 60_000;

    const stale = fakeEnv();
    await runScheduled(stale.env, fakeDeps(good).deps, Date.parse('2026-12-12T02:20:00Z'), CRON);
    const stored = JSON.parse(stale.store.get(KV_KEYS.earthEvents)!) as { staleAfter: string };
    stored.staleAfter = new Date(at).toISOString();
    stale.store.set(KV_KEYS.earthEvents, JSON.stringify(stored));
    clearMemo();
    const recovering = fakeDeps(good, new Date(at).toISOString());
    expect(await runScheduled(stale.env, recovering.deps, at, CRON)).toMatchObject({
      job: 'eonet',
      ok: true,
    });
    expect(recovering.calls).toHaveLength(1);
    expect(JSON.parse(stale.store.get(KV_KEYS.earthEvents)!)).toMatchObject({
      fetchedAt: new Date(at).toISOString(),
    });

    const fresh = fakeEnv();
    await runScheduled(fresh.env, fakeDeps(good).deps, Date.parse('2026-12-12T02:20:00Z'), CRON);
    const held = JSON.parse(fresh.store.get(KV_KEYS.earthEvents)!) as { staleAfter: string };
    held.staleAfter = new Date(at + 60_000).toISOString();
    fresh.store.set(KV_KEYS.earthEvents, JSON.stringify(held));
    clearMemo();
    const idle = fakeDeps(good, new Date(at).toISOString());
    expect(await runScheduled(fresh.env, idle.deps, at, CRON)).toEqual({
      job: null,
      ok: true,
      detail: 'idle slot',
    });
    expect(idle.calls).toEqual([]);
  });

  it('never runs the space station on an idle slot, even when its orbit is stale (AC-5)', async () => {
    const { env } = fakeEnv();
    const past = '2026-12-12T00:00:00.000Z';
    const later = '2026-12-13T00:00:00.000Z';
    for (const key of Object.values(KV_KEYS)) {
      await env.STW_CACHE.put(
        key,
        JSON.stringify({ staleAfter: key === KV_KEYS.iss ? past : later }),
      );
    }
    const { deps, calls } = fakeDeps(good, '2026-12-12T12:00:00.000Z');
    for (const slot of IDLE_SLOTS) {
      const at = Date.parse('2026-12-12T00:00:00Z') + slot * 10 * 60_000;
      const result = await runScheduled(env, deps, at, CRON);
      expect(result.job, `slot ${slot}`).not.toBe('iss');
      clearMemo();
    }
    expect(calls.filter((url) => url.includes('celestrak') || url.includes('gp.php'))).toEqual([]);
  });

  it('does not retry HTTP 429 for jobs other than eonet', async () => {
    const { env } = fakeEnv();
    const { deps, calls } = fakeDeps({ ...good, 'cad.api': { status: 429, body: '' } });
    const slept: number[] = [];
    deps.sleep = async (ms) => {
      slept.push(ms);
    };
    expect(await runScheduled(env, deps, ASTEROID_SLOT, CRON)).toMatchObject({
      job: 'asteroids',
      ok: false,
    });
    expect(
      calls.filter((url) => url.includes('cad.api') && !url.includes('pha=true')),
    ).toHaveLength(1);
    expect(slept).toEqual([]);
  });

  it('runs a named job through the local test hook, and rejects unknown names', async () => {
    const { env } = fakeEnv();
    const { deps, calls } = fakeDeps(good);
    expect(await runScheduled(env, deps, IDLE_SLOT, 'job:asteroids')).toMatchObject({
      job: 'asteroids',
      ok: true,
    });
    expect(await runScheduled(env, deps, IDLE_SLOT, 'job:toString')).toMatchObject({
      job: null,
      ok: false,
    });
    expect(calls).toHaveLength(2);
  });
});

describe('/api routes', () => {
  it('answers "no data yet" (not an error) before the first refresh', async () => {
    const { env } = fakeEnv();
    const { res, body } = await get<ApiResponse<AsteroidsData>>(env, '/api/asteroids');
    expect(res.status).toBe(200);
    expect(body).toEqual({ ok: false, reason: 'no-data-yet' });
    expect(res.headers.get('cache-control')).toBe('no-store');

    const summary = await get<{ ok: boolean; summary: SummaryData }>(env, '/api/summary');
    expect(summary.body).toEqual({ ok: true, summary: {} });
  });

  it('serves cached data with a cache header', async () => {
    const { env } = fakeEnv();
    await runScheduled(env, fakeDeps(good).deps, ASTEROID_SLOT, CRON);
    const { res, body } = await get<ApiResponse<AsteroidsData>>(env, '/api/asteroids');
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.headers.get('cache-control')).toBe('public, max-age=300');
    expect(body.ok && body.payload.data.flybys.length).toBe(73);
  });

  it('never calls upstream and reads KV once per minute per key', async () => {
    const { env, ops } = fakeEnv();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await runScheduled(env, fakeDeps(good).deps, ASTEROID_SLOT, CRON);
    clearMemo();
    ops.get = 0;
    for (let i = 0; i < 25; i++) await get(env, '/api/asteroids');
    expect(ops.get).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('returns a typed answer, not a crash, when KV is unavailable', async () => {
    const { env } = fakeEnv();
    env.STW_CACHE.get = async () => {
      throw new Error('KV is down');
    };
    const { res, body } = await get<ApiResponse<AsteroidsData>>(env, '/api/asteroids');
    expect(res.status).toBe(503);
    expect(body).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('rejects unknown paths and write methods', async () => {
    const { env } = fakeEnv();
    expect((await get(env, '/api/nope')).res.status).toBe(404);
    const post = await handleApi(
      new Request('https://site.test/api/asteroids', { method: 'POST' }),
      env,
    );
    expect(post.status).toBe(405);
  });
});
