// The space station's orbit: CelesTrak's response, the checks that keep any
// other orbit out of the cache, the refresh job and its API route.
// Recorded response only, never the live service.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  elementsAgeHours,
  elementsAreOld,
  ISS_ELEMENTS_OLD_AFTER_HOURS,
  issSummaryHeadline,
  lapsPerDay,
  orbitMinutes,
} from '../../src/shared/iss.ts';
import {
  IssEnvelopeSchema,
  KV_KEYS,
  type ApiResponse,
  type IssData,
  type SummaryData,
} from '../../src/shared/types.ts';
import { CELESTRAK_TIMEOUT_MS, runScheduled } from '../../src/worker/jobs.ts';
import { clearMemo } from '../../src/worker/kv.ts';
import { IDLE_SLOTS, jobForSlot, slotOf } from '../../src/worker/schedule.ts';
import { normalizeIssElements } from '../../src/worker/sources/celestrak.ts';
import { UpstreamShapeError } from '../../src/worker/sources/errors.ts';
import { CELESTRAK, CRON, fakeDeps, fakeEnv, get } from './fake-worker.ts';
import { fixtureIss, fixtureJson, fixtureText, SPACE_NOW } from './fixtures.ts';

const now = new Date(SPACE_NOW);
const recorded = (): Record<string, unknown>[] =>
  fixtureJson<Record<string, unknown>[]>('celestrak/iss.json');
const withField = (changes: Record<string, unknown>): unknown => [{ ...recorded()[0], ...changes }];
const QUERY = `${CELESTRAK}/NORAD/elements/gp.php?CATNR=25544&FORMAT=JSON`;
const ISS_SLOT = Date.parse('2026-12-12T02:40:00Z');

beforeEach(() => {
  clearMemo();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('normalizeIssElements', () => {
  it('reads the recorded orbit', () => {
    const data = normalizeIssElements(recorded(), now);
    expect(data.catalogName).toBe('ISS (ZARYA)');
    // Microseconds upstream; milliseconds and an explicit zone here.
    expect(data.epoch).toBe('2026-12-12T10:05:20.064Z');
    expect(data.elements).toEqual({
      OBJECT_NAME: 'ISS (ZARYA)',
      OBJECT_ID: '1998-067A',
      EPOCH: '2026-12-12T10:05:20.064768',
      MEAN_MOTION: 15.49849155,
      ECCENTRICITY: 0.0007195,
      INCLINATION: 51.631,
      RA_OF_ASC_NODE: 137.9864,
      ARG_OF_PERICENTER: 121.696,
      MEAN_ANOMALY: 238.4731,
      EPHEMERIS_TYPE: 0,
      CLASSIFICATION_TYPE: 'U',
      NORAD_CAT_ID: 25544,
      ELEMENT_SET_NO: 999,
      REV_AT_EPOCH: 59938,
      BSTAR: 0.00012695,
      MEAN_MOTION_DOT: 6.761e-5,
      MEAN_MOTION_DDOT: 0,
    });
  });

  it('agrees with the two-line form recorded at the same time', () => {
    const [, line1, line2] = fixtureText('celestrak/iss.tle').split(/\r?\n/) as [
      string,
      string,
      string,
    ];
    const e = fixtureIss().elements;
    expect(line1.slice(2, 7)).toBe(String(e.NORAD_CAT_ID));
    expect(line2.slice(2, 7)).toBe(String(e.NORAD_CAT_ID));
    expect(Number(line2.slice(8, 16))).toBe(e.INCLINATION);
    expect(Number(`0.${line2.slice(26, 33)}`)).toBe(e.ECCENTRICITY);
    expect(Number(line2.slice(52, 63))).toBe(e.MEAN_MOTION);
    expect(Number(line2.slice(63, 68))).toBe(e.REV_AT_EPOCH);
    // Day 346 of 2026 is December 12.
    expect(line1.slice(18, 23)).toBe('26346');
  });

  it('drops fields it does not know and picks the station out of a longer list', () => {
    const other = { ...recorded()[0], NORAD_CAT_ID: 48274, OBJECT_NAME: 'CSS (TIANHE)' };
    const data = normalizeIssElements([other, { ...recorded()[0], SURPRISE: '<b>hi</b>' }], now);
    expect(data.catalogName).toBe('ISS (ZARYA)');
    expect(data.elements).not.toHaveProperty('SURPRISE');
  });

  it.each([
    ['not an array', { error: 'No GP data found' }],
    ['an empty array', []],
    ['another satellite only', withField({ NORAD_CAT_ID: 48274 })],
    ['the station twice', [...recorded(), ...recorded()]],
    ['an orbit that is too low to be the station', withField({ MEAN_MOTION: 16.4 })],
    ['an orbit that is too high', withField({ MEAN_MOTION: 14.2 })],
    ['a different tilt', withField({ INCLINATION: 97.4 })],
    ['a stretched orbit', withField({ ECCENTRICITY: 0.2 })],
    ['a number sent as text', withField({ MEAN_MOTION: '15.49849155' })],
    ['a missing drag term', withField({ BSTAR: undefined })],
    ['not a number', withField({ MEAN_ANOMALY: Number.NaN })],
    ['an angle past a full turn', withField({ RA_OF_ASC_NODE: 400 })],
    ['an unreadable date', withField({ EPOCH: '12 Dec 2026' })],
    ['a date that does not exist', withField({ EPOCH: '2026-13-45T10:05:20' })],
    ['an orbit dated next week', withField({ EPOCH: '2026-12-19T10:05:20.000000' })],
    ['an orbit from the summer', withField({ EPOCH: '2026-07-01T10:05:20.000000' })],
    ['markup in a name that is too long', withField({ OBJECT_NAME: '<script>'.repeat(20) })],
  ])('refuses %s', (_name, raw) => {
    expect(() => normalizeIssElements(raw, now)).toThrow(UpstreamShapeError);
  });

  it('accepts an orbit measured up to 30 days ago and up to a day ahead', () => {
    expect(() =>
      normalizeIssElements(withField({ EPOCH: '2026-11-12T19:40:01' }), now),
    ).not.toThrow();
    expect(() =>
      normalizeIssElements(withField({ EPOCH: '2026-12-13T19:39:59' }), now),
    ).not.toThrow();
  });
});

describe('words and numbers from the elements', () => {
  const data = fixtureIss();

  it('gives the lap time, laps a day and the age of the orbit', () => {
    expect(orbitMinutes(data)).toBeCloseTo(92.912, 3);
    expect(lapsPerDay(data)).toBe(15.49849155);
    expect(elementsAgeHours(data, Date.parse(SPACE_NOW))).toBeCloseTo(9.578, 3);
    expect(elementsAgeHours(data, Date.parse('2026-12-12T09:00:00Z'))).toBe(0);
  });

  it('calls the orbit old after three days', () => {
    const epoch = Date.parse(data.epoch);
    expect(ISS_ELEMENTS_OLD_AFTER_HOURS).toBe(72);
    expect(elementsAreOld(data, epoch + 71 * 3_600_000)).toBe(false);
    expect(elementsAreOld(data, epoch + 73 * 3_600_000)).toBe(true);
  });

  it('writes the home page sentence without a place or a distance', () => {
    expect(issSummaryHeadline(data)).toBe(
      'The International Space Station is circling the Earth once every 93 minutes. That is 15.5 laps a day.',
    );
  });
});

describe('orbit refresh', () => {
  const body = fixtureText('celestrak/iss.json');
  const summaryIn = (store: Map<string, string>) =>
    JSON.parse(store.get(KV_KEYS.summary)!) as SummaryData;

  it('owns a slot every three hours', () => {
    expect(jobForSlot(slotOf(ISS_SLOT))).toBe('iss');
    expect(jobForSlot(slotOf(ISS_SLOT + 3 * 3_600_000))).toBe('iss');
    expect(jobForSlot(slotOf(ISS_SLOT + 2 * 3_600_000))).not.toBe('iss');
  });

  it('makes one request in its slot and stores a valid envelope and the headline', async () => {
    const { env, store, ops } = fakeEnv();
    const { deps, calls } = fakeDeps({ [CELESTRAK]: { body } }, SPACE_NOW);
    expect(await runScheduled(env, deps, ISS_SLOT, CRON)).toEqual({
      job: 'iss',
      ok: true,
      detail: 'orbit measured 2026-12-12T10:05:20.064Z',
    });
    expect(calls).toEqual([QUERY]);
    expect(ops.put).toBe(2);

    const envelope = IssEnvelopeSchema.parse(JSON.parse(store.get(KV_KEYS.iss)!));
    expect(envelope.fetchedAt).toBe(SPACE_NOW);
    expect(envelope.staleAfter).toBe('2026-12-13T02:10:00.000Z'); // 2 x 3 h + 30 min later
    expect(envelope.source).toEqual([
      {
        name: 'CelesTrak orbit data (from the US Space Force satellite catalog)',
        url: 'https://celestrak.org/NORAD/elements/',
        credit: 'CelesTrak, Dr. T.S. Kelso',
      },
    ]);
    expect(envelope.data).toEqual(fixtureIss());
    expect(summaryIn(store).iss).toEqual({
      headline: issSummaryHeadline(fixtureIss()),
      fetchedAt: SPACE_NOW,
      staleAfter: '2026-12-13T02:10:00.000Z',
    });
  });

  it('is served by /api/iss, which only reads the cache', async () => {
    const { env } = fakeEnv();
    const empty = await get<ApiResponse<IssData>>(env, '/api/iss');
    expect(empty.body).toEqual({ ok: false, reason: 'no-data-yet' });

    await runScheduled(env, fakeDeps({ [CELESTRAK]: { body } }, SPACE_NOW).deps, ISS_SLOT, CRON);
    clearMemo();
    const full = await get<ApiResponse<IssData>>(env, '/api/iss');
    expect(full.res.headers.get('cache-control')).toBe('public, max-age=300');
    expect(full.body.ok && full.body.payload.data.elements.NORAD_CAT_ID).toBe(25544);
  });

  it.each([
    // What CelesTrak sends when asked again before its data has changed.
    [
      'CelesTrak refuses a repeat with 403',
      { status: 403, body: 'GP data has not updated since your last successful download' },
    ],
    ['CelesTrak answers 503', { status: 503, body: '' }],
    ['the connection fails', new Error('Network connection lost.')],
    ['a text message arrives with status 200', { body: 'No GP data found' }],
    ['the list is empty', { body: '[]' }],
    ['another satellite arrives', { body: JSON.stringify(withField({ NORAD_CAT_ID: 20580 })) }],
  ])('leaves the cache untouched when %s', async (_name, reply) => {
    const { env, store, ops } = fakeEnv();
    await runScheduled(env, fakeDeps({ [CELESTRAK]: { body } }, SPACE_NOW).deps, ISS_SLOT, CRON);
    const before = { iss: store.get(KV_KEYS.iss), summary: store.get(KV_KEYS.summary) };
    const puts = ops.put;

    const { deps, calls } = fakeDeps({ [CELESTRAK]: reply }, '2026-12-12T23:00:00.000Z');
    const result = await runScheduled(env, deps, ISS_SLOT + 3 * 3_600_000, CRON);
    expect(result).toMatchObject({ job: 'iss', ok: false });
    // One try, no retry: CelesTrak blocks clients that repeat refused requests.
    expect(calls).toHaveLength(1);
    expect(ops.put).toBe(puts);
    expect(store.get(KV_KEYS.iss)).toBe(before.iss);
    expect(store.get(KV_KEYS.summary)).toBe(before.summary);
  });

  it('waits up to 60 s for CelesTrak, which took more than 12 s from Cloudflare', async () => {
    const { env, store } = fakeEnv();
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    try {
      const result = await runScheduled(
        env,
        fakeDeps({ [CELESTRAK]: { body } }, SPACE_NOW).deps,
        ISS_SLOT,
        CRON,
      );
      expect(result).toMatchObject({ job: 'iss', ok: true });
      expect(timeout).toHaveBeenCalledExactlyOnceWith(CELESTRAK_TIMEOUT_MS);
      expect(CELESTRAK_TIMEOUT_MS).toBe(60_000);
      expect(store.has(KV_KEYS.iss)).toBe(true);
    } finally {
      timeout.mockRestore();
    }
  });

  it('says in the log how long it waited when CelesTrak does not answer', async () => {
    const { env, ops } = fakeEnv();
    const late = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    const result = await runScheduled(
      env,
      fakeDeps({ [CELESTRAK]: late }, SPACE_NOW).deps,
      ISS_SLOT,
      CRON,
    );
    expect(result).toEqual({
      job: 'iss',
      ok: false,
      detail: expect.stringMatching(/^UpstreamHttpError: No answer from \S+ within 60 s$/),
    });
    expect(ops.put).toBe(0);
  });

  it('is not retried on idle slots when the cache has never held it', async () => {
    const { env } = fakeEnv();
    // Every other key is present, so the only thing missing is the orbit.
    for (const key of Object.values(KV_KEYS)) {
      if (key !== KV_KEYS.iss) await env.STW_CACHE.put(key, '{}');
    }
    const { deps, calls } = fakeDeps({}, SPACE_NOW);
    const idle = Date.parse('2026-12-12T00:40:00Z');
    expect(await runScheduled(env, deps, idle, CRON)).toEqual({
      job: null,
      ok: true,
      detail: 'idle slot',
    });
    expect(calls).toEqual([]);
  });

  it('is not retried on idle slots when the stored orbit is stale', async () => {
    const { env } = fakeEnv();
    for (const key of Object.values(KV_KEYS)) {
      await env.STW_CACHE.put(
        key,
        JSON.stringify({
          staleAfter: key === KV_KEYS.iss ? '2026-12-12T00:00:00.000Z' : '2026-12-13T00:00:00.000Z',
        }),
      );
    }
    const { deps, calls } = fakeDeps({ [CELESTRAK]: { body } }, SPACE_NOW);
    for (const slot of IDLE_SLOTS) {
      const at = Date.parse('2026-12-12T00:00:00Z') + slot * 10 * 60_000;
      expect(await runScheduled(env, deps, at, CRON)).toEqual({
        job: null,
        ok: true,
        detail: 'idle slot',
      });
      clearMemo();
    }
    expect(calls).toEqual([]);
  });
});
