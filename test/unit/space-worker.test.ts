import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CmeEnvelopeSchema,
  KpEnvelopeSchema,
  KV_KEYS,
  type ApiResponse,
  type CmeData,
  type KpData,
  type SummaryData,
} from '../../src/shared/types.ts';
import { runScheduled } from '../../src/worker/jobs.ts';
import { clearMemo } from '../../src/worker/kv.ts';
import { CRON, fakeDeps, fakeEnv, get, NASA_API, SWPC, type Reply } from './fake-worker.ts';
import { fixtureText, SPACE_NOW } from './fixtures.ts';

const KP = `${SWPC}/products/noaa-planetary-k-index.json`;
const FORECAST = `${SWPC}/products/noaa-planetary-k-index-forecast.json`;
const good: Record<string, Reply> = {
  [KP]: { body: fixtureText('swpc/planetary-k-index.json') },
  [FORECAST]: { body: fixtureText('swpc/planetary-k-index-forecast.json') },
  [NASA_API]: { body: fixtureText('donki/cme-7d.json') },
};
const KP_SLOT = Date.parse('2026-12-12T19:10:00Z');
const CME_SLOT = Date.parse('2026-12-12T19:20:00Z');
const summaryIn = (store: Map<string, string>) =>
  JSON.parse(store.get(KV_KEYS.summary)!) as SummaryData;

beforeEach(() => {
  clearMemo();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('Kp refresh', () => {
  it('fetches both NOAA files in its slot and stores a valid envelope', async () => {
    const { env, store } = fakeEnv();
    const { deps, calls } = fakeDeps(good, SPACE_NOW);
    expect(await runScheduled(env, deps, KP_SLOT, CRON)).toMatchObject({
      job: 'kp',
      ok: true,
      detail: '58 measured, 17 forecast',
    });
    expect(calls.sort()).toEqual([FORECAST, KP].sort());

    const envelope = KpEnvelopeSchema.parse(JSON.parse(store.get(KV_KEYS.spaceWeatherKp)!));
    expect(envelope.fetchedAt).toBe(SPACE_NOW);
    expect(envelope.staleAfter).toBe('2026-12-12T22:10:00.000Z'); // 2 x 1 h + 30 min later
    expect(envelope.source.map((s) => s.credit)).toEqual(['NOAA Space Weather Prediction Center']);
    expect(envelope.data.readings).toHaveLength(75);
  });

  it('still refreshes when the forecast is down, keeping the forecast it had', async () => {
    const { env, store } = fakeEnv();
    await runScheduled(env, fakeDeps(good, SPACE_NOW).deps, KP_SLOT, CRON);
    clearMemo();

    const later = '2026-12-12T20:10:00.000Z';
    const { deps } = fakeDeps({ ...good, [FORECAST]: { status: 503, body: '' } }, later);
    expect(await runScheduled(env, deps, KP_SLOT + 3_600_000, CRON)).toMatchObject({ ok: true });
    const envelope = KpEnvelopeSchema.parse(JSON.parse(store.get(KV_KEYS.spaceWeatherKp)!));
    expect(envelope.fetchedAt).toBe(later);
    expect(envelope.data.forecastFetchedAt).toBe(SPACE_NOW);
    expect(envelope.data.readings.filter((r) => r.kind === 'predicted')).toHaveLength(17);
  });

  it('leaves KV alone when NOAA is unreachable or sends nonsense', async () => {
    const failures: Record<string, Reply>[] = [
      { [KP]: new Error('Network connection lost.'), [FORECAST]: { status: 503, body: '' } },
      { [KP]: { body: '<html>Maintenance</html>' }, [FORECAST]: { body: '{"oops":true}' } },
      { [KP]: { body: '[]' }, [FORECAST]: { body: '[]' } },
    ];
    for (const replies of failures) {
      clearMemo();
      const { env, store } = fakeEnv();
      await runScheduled(env, fakeDeps(good, SPACE_NOW).deps, KP_SLOT, CRON);
      const before = new Map(store);
      clearMemo();
      const result = await runScheduled(
        env,
        fakeDeps({ ...good, ...replies }, '2026-12-12T20:10:00.000Z').deps,
        KP_SLOT + 3_600_000,
        CRON,
      );
      expect(result).toMatchObject({ job: 'kp', ok: false });
      expect(store).toEqual(before);
    }
  });
});

describe('eruption refresh', () => {
  it('asks DONKI for the last 7 days and stores a valid envelope', async () => {
    const { env, store } = fakeEnv();
    const { deps, calls } = fakeDeps(good, SPACE_NOW);
    expect(await runScheduled(env, deps, CME_SLOT, CRON)).toMatchObject({
      job: 'cme',
      ok: true,
      detail: '15 eruptions',
    });
    expect(calls).toEqual([
      `${NASA_API}/DONKI/CME?startDate=2026-12-05&endDate=2026-12-12&api_key=DEMO_KEY`,
    ]);
    const envelope = CmeEnvelopeSchema.parse(JSON.parse(store.get(KV_KEYS.spaceWeatherCme)!));
    expect(envelope.fetchedAt).toBe(SPACE_NOW);
    expect(envelope.staleAfter).toBe('2026-12-13T00:10:00.000Z'); // 2 x 2 h + 30 min later
    expect(envelope.source.map((s) => s.credit)).toEqual([
      'NASA Community Coordinated Modeling Center',
    ]);
    expect(envelope.data.eruptions).toHaveLength(15);
    expect(envelope.data.windowEnd).toBe('2026-12-13T00:00:00.000Z');
  });

  it('sends the configured key, and never writes it to the log', async () => {
    const { env } = fakeEnv();
    env.NASA_API_KEY = 'abc123SECRET';
    const { deps, calls } = fakeDeps(good, SPACE_NOW);
    await runScheduled(env, deps, CME_SLOT, CRON);
    expect(calls[0]).toContain('api_key=abc123SECRET');

    clearMemo();
    const failing = fakeDeps(
      { [NASA_API]: new Error(`fetch failed for ${calls[0]}`) },
      SPACE_NOW,
    ).deps;
    const result = await runScheduled(env, failing, CME_SLOT, CRON);
    expect(result.ok).toBe(false);
    expect(result.detail).not.toContain('abc123SECRET');
    const logged = vi.mocked(console.error).mock.calls.flat().join(' ');
    expect(logged).toContain('api_key=(hidden)');
    expect(logged).not.toContain('abc123SECRET');
  });

  it('leaves KV alone when DONKI is rate limited, down or malformed', async () => {
    const failures: Reply[] = [
      { status: 429, body: '{"error":{"code":"OVER_RATE_LIMIT"}}' },
      { status: 503, body: 'upstream connect error' },
      { body: '{"error":{"code":"OVER_RATE_LIMIT"}}' },
      { body: '<html>' },
      new Error('Network connection lost.'),
    ];
    for (const reply of failures) {
      clearMemo();
      const { env, store } = fakeEnv();
      await runScheduled(env, fakeDeps(good, SPACE_NOW).deps, CME_SLOT, CRON);
      const before = new Map(store);
      clearMemo();
      const result = await runScheduled(
        env,
        fakeDeps({ [NASA_API]: reply }, '2026-12-12T21:20:00.000Z').deps,
        CME_SLOT + 7_200_000,
        CRON,
      );
      expect(result).toMatchObject({ job: 'cme', ok: false });
      expect(store).toEqual(before);
    }
  });
});

describe('space weather summary and routes', () => {
  it('writes one headline from whichever halves have arrived', async () => {
    const { env, store } = fakeEnv();
    const { deps } = fakeDeps(good, SPACE_NOW);
    store.set(
      KV_KEYS.summary,
      JSON.stringify({
        earth: { headline: 'kept', fetchedAt: SPACE_NOW, staleAfter: SPACE_NOW },
      }),
    );
    await runScheduled(env, deps, KP_SLOT, CRON);
    expect(summaryIn(store).spaceWeather?.headline).toBe(
      'Earth\u2019s magnetic field is calm: Kp 1 out of 9.',
    );
    clearMemo();
    await runScheduled(env, deps, CME_SLOT, CRON);
    const summary = summaryIn(store);
    expect(summary.spaceWeather?.headline).toBe(
      'The Sun launched 15 eruptions in 7 days. NASA\u2019s model has 2 brushing past Earth in the next few days. Earth\u2019s magnetic field is calm: Kp 1 out of 9.',
    );
    expect(summary.spaceWeather?.staleAfter).toBe('2026-12-13T00:10:00.000Z');
    expect(summary.earth?.headline).toBe('kept');
  });

  it('leaves out a stored half that has gone stale instead of passing it off as new', async () => {
    const { env, store } = fakeEnv();
    // The eruptions arrive once, then DONKI refuses every call (DEMO_KEY, HTTP 429).
    await runScheduled(env, fakeDeps(good, SPACE_NOW).deps, CME_SLOT, CRON);
    clearMemo();
    const cme = CmeEnvelopeSchema.parse(JSON.parse(store.get(KV_KEYS.spaceWeatherCme)!));
    expect(Date.parse(cme.staleAfter)).toBeLessThan(Date.parse('2026-12-16T19:10:00Z'));

    const days = '2026-12-16T19:10:00.000Z';
    expect(
      await runScheduled(env, fakeDeps(good, days).deps, Date.parse(days), CRON),
    ).toMatchObject({ job: 'kp', ok: true });
    const summary = summaryIn(store).spaceWeather!;
    expect(summary.headline).not.toContain('eruption');
    expect(summary.headline).toMatch(/^Earth\u2019s magnetic field is /);
    expect(summary.fetchedAt).toBe(days);

    // While both halves are fresh, the sentence still carries both.
    clearMemo();
    const cmeSlot = Date.parse('2026-12-16T19:20:00Z');
    expect(await runScheduled(env, fakeDeps(good, days).deps, cmeSlot, CRON)).toMatchObject({
      job: 'cme',
      ok: true,
    });
    expect(summaryIn(store).spaceWeather!.headline).toContain('eruption');
  });

  it('serves both from KV, and says so calmly when there is nothing yet', async () => {
    const { env, ops } = fakeEnv();
    for (const path of ['/api/space-weather/kp', '/api/space-weather/eruptions']) {
      const { res, body } = await get<ApiResponse<unknown>>(env, path);
      expect(res.status).toBe(200);
      expect(body).toEqual({ ok: false, reason: 'no-data-yet' });
    }
    clearMemo();
    const { deps, calls } = fakeDeps(good, SPACE_NOW);
    await runScheduled(env, deps, KP_SLOT, CRON);
    await runScheduled(env, deps, CME_SLOT, CRON);
    clearMemo();
    const upstreamCalls = calls.length;
    ops.get = 0;

    const kp = await get<ApiResponse<KpData>>(env, '/api/space-weather/kp');
    expect(kp.res.headers.get('cache-control')).toBe('public, max-age=300');
    expect(kp.body.ok && kp.body.payload.data.readings).toHaveLength(75);
    const cme = await get<ApiResponse<CmeData>>(env, '/api/space-weather/eruptions/');
    expect(cme.body.ok && cme.body.payload.data.eruptions).toHaveLength(15);
    // One KV read each, and visitors never cause an upstream call.
    expect(ops.get).toBe(2);
    expect(calls).toHaveLength(upstreamCalls);
  });
});
