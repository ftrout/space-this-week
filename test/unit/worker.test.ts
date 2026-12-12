import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AsteroidsEnvelopeSchema,
  KV_KEYS,
  type ApiResponse,
  type AsteroidsData,
  type SummaryData,
} from '../../src/shared/types.ts';
import type { Deps, Env } from '../../src/worker/env.ts';
import { runScheduled } from '../../src/worker/jobs.ts';
import { clearMemo } from '../../src/worker/kv.ts';
import { handleApi } from '../../src/worker/routes.ts';
import { FIXTURE_NOW, fixtureText } from './fixtures.ts';

const BASE = 'https://jpl.test';

/** An in-memory stand-in for the KV namespace that counts operations. */
function fakeEnv() {
  const store = new Map<string, string>();
  const ops = { get: 0, put: 0 };
  const env: Env = {
    JPL_SSD_BASE: BASE,
    STW_CACHE: {
      get: async (key) => {
        ops.get++;
        const v = store.get(key);
        return v === undefined ? null : (JSON.parse(v) as unknown);
      },
      put: async (key, value) => {
        ops.put++;
        store.set(key, value);
      },
    },
  };
  return { env, store, ops };
}

type Reply = { status?: number; body: string } | Error;

/** A fetch that answers from a table of URL fragments, and records calls. */
function fakeDeps(replies: Record<string, Reply>, now = FIXTURE_NOW) {
  const calls: string[] = [];
  const deps: Deps = {
    now: () => new Date(now),
    fetch: async (input) => {
      const url = String(input);
      calls.push(url);
      // Longest fragment wins, so "pha=true" beats "cad.api".
      const key = Object.keys(replies)
        .filter((k) => url.includes(k))
        .sort((a, b) => b.length - a.length)[0];
      const reply = key === undefined ? undefined : replies[key];
      if (reply === undefined) throw new Error(`unexpected fetch: ${url}`);
      if (reply instanceof Error) throw reply;
      return new Response(reply.body, { status: reply.status ?? 200 });
    },
  };
  return { deps, calls };
}

const good: Record<string, Reply> = {
  'cad.api': { body: fixtureText('cad/window.json') },
  'pha=true': { body: fixtureText('cad/window-pha.json') },
  'sentry.api': { body: fixtureText('sentry/summary-trimmed.json') },
};
const get = async <T>(env: Env, path: string) => {
  const res = await handleApi(new Request(`https://site.test${path}`), env);
  return { res, body: (await res.json()) as T };
};
const ASTEROID_SLOT = Date.parse('2026-12-12T03:00:00Z');
const IDLE_SLOT = Date.parse('2026-12-12T03:10:00Z');
const CRON = '*/10 * * * *';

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
    const { deps, calls } = fakeDeps(good);

    expect(await runScheduled(env, deps, IDLE_SLOT, CRON)).toMatchObject({
      job: 'sentry',
      ok: true,
    });
    expect(calls).toHaveLength(1);
    clearMemo();
    expect(await runScheduled(env, deps, IDLE_SLOT + 600_000, CRON)).toMatchObject({
      job: 'asteroids',
    });
    clearMemo();
    expect(await runScheduled(env, deps, IDLE_SLOT + 1_200_000, CRON)).toMatchObject({ job: null });
    expect(calls).toHaveLength(3);
    expect([...store.keys()].sort()).toEqual(Object.values(KV_KEYS).sort());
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
