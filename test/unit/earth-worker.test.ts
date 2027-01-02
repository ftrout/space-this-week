import { beforeEach, describe, expect, it, vi } from 'vitest';
import { earthPhotoPath } from '../../src/shared/earth.ts';
import {
  EarthEventsEnvelopeSchema,
  EarthPhotosEnvelopeSchema,
  KV_KEYS,
  type ApiResponse,
  type EarthEventsData,
  type EarthPhotosData,
  type Envelope,
  type SummaryData,
} from '../../src/shared/types.ts';
import type { Deps } from '../../src/worker/env.ts';
import { EONET_TIMEOUT_MS, refreshEonet, runJob, runScheduled } from '../../src/worker/jobs.ts';
import { clearMemo } from '../../src/worker/kv.ts';
import { handleApi } from '../../src/worker/routes.ts';
import { EPIC_PHOTOS_PER_RUN } from '../../src/worker/schedule.ts';
import { UpstreamHttpError } from '../../src/worker/upstream.ts';
import { CRON, EONET, EPIC, fakeDeps, fakeEnv, get, type Reply } from './fake-worker.ts';
import { FIXTURE_NOW, fixtureBytes, fixtureJson, fixtureText } from './fixtures.ts';

const LIST = `${EPIC}/api/natural`;
const IMAGES = `${EPIC}/archive`;
const photo = fixtureBytes('epic/sample-thumb.jpg');

const good: Record<string, Reply> = {
  [EONET]: { body: fixtureText('eonet/events-open-30d.json') },
  [LIST]: { body: fixtureText('epic/natural.json') },
  [IMAGES]: { body: photo },
};
const EONET_SLOT = Date.parse('2026-12-12T02:20:00Z');
const EPIC_SLOT = Date.parse('2026-12-12T03:50:00Z');
const photosIn = (store: Map<string, string>) =>
  EarthPhotosEnvelopeSchema.parse(JSON.parse(store.get(KV_KEYS.earthPhotos)!)).data.photos;

beforeEach(() => {
  clearMemo();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('natural events refresh', () => {
  it('asks EONET for 30 days of open events and stores a valid envelope', async () => {
    const { env, store } = fakeEnv();
    const { deps, calls } = fakeDeps(good);
    expect(await runScheduled(env, deps, EONET_SLOT, CRON)).toMatchObject({
      job: 'eonet',
      ok: true,
    });
    expect(calls).toEqual([`${EONET}/api/v3/events?status=open&days=30&limit=200`]);

    const envelope = EarthEventsEnvelopeSchema.parse(JSON.parse(store.get(KV_KEYS.earthEvents)!));
    expect(envelope.fetchedAt).toBe(FIXTURE_NOW);
    expect(envelope.staleAfter).toBe('2026-12-12T12:40:00.000Z'); // 2 x 2 h + 30 min later
    expect(envelope.source.map((s) => s.credit)).toEqual(['NASA Earth Observatory']);
    expect(envelope.data.events).toHaveLength(42);
    expect(envelope.data.windowStart).toBe('2026-11-12T08:10:00.000Z');
  });

  it('adds its headline to the summary without touching the others', async () => {
    const { env, store } = fakeEnv();
    store.set(
      KV_KEYS.summary,
      JSON.stringify({
        asteroids: { headline: 'x', fetchedAt: FIXTURE_NOW, staleAfter: FIXTURE_NOW },
      }),
    );
    await runScheduled(env, fakeDeps(good).deps, EONET_SLOT, CRON);
    const summary = JSON.parse(store.get(KV_KEYS.summary)!) as SummaryData;
    expect(summary.asteroids?.headline).toBe('x');
    expect(summary.earth?.headline).toMatch(
      /^NASA is tracking 42 natural events on Earth right now/,
    );
  });

  it.each<[string, Reply]>([
    ['EONET is down (503)', { status: 503, body: 'Service Unavailable' }],
    ['the request times out', new DOMException('timed out', 'TimeoutError')],
    ['the body is not JSON', { body: '<?xml version="1.0"?><rss/>' }],
    ['the list comes back empty', { body: '{"title":"EONET Events","events":[]}' }],
  ])('keeps the last good events when %s', async (_label, reply) => {
    const { env, store } = fakeEnv();
    await runScheduled(env, fakeDeps(good).deps, EONET_SLOT, CRON);
    const before = new Map(store);
    const later = fakeDeps({ ...good, [EONET]: reply }, '2026-12-12T11:00:00.000Z');
    const result = await runScheduled(env, later.deps, EONET_SLOT + 7_200_000, CRON);
    expect(result.ok).toBe(false);
    expect(store).toEqual(before);
    const { body } = await get<ApiResponse<EarthEventsData>>(env, '/api/earth/events');
    expect(body.ok && body.payload.fetchedAt).toBe(FIXTURE_NOW);
  });
});

const EONET_URL = `${EONET}/api/v3/events?status=open&days=30&limit=200`;
const EONET_BODY = fixtureText('eonet/events-open-30d.json');
const LATER = '2026-12-12T11:00:00.000Z';

type Attempt =
  { status: number; retryAfter?: string; body?: string } | { timeout: true } | { ok: true };

/** A fetch that answers EONET with a scripted sequence, and records sleeps. */
function eonetAttempts(attempts: Attempt[], now = LATER) {
  const calls: string[] = [];
  const slept: number[] = [];
  let i = 0;
  const deps: Deps = {
    now: () => new Date(now),
    sleep: async (ms) => {
      slept.push(ms);
    },
    fetch: async (input) => {
      const url = String(input);
      calls.push(url);
      const attempt = attempts[i] ?? attempts.at(-1)!;
      i += 1;
      if ('timeout' in attempt) throw new DOMException('timed out', 'TimeoutError');
      if ('ok' in attempt) return new Response(EONET_BODY, { status: 200 });
      const headers = new Headers();
      if (attempt.retryAfter !== undefined) headers.set('Retry-After', attempt.retryAfter);
      return new Response(attempt.body ?? 'Too Many Requests', {
        status: attempt.status,
        headers,
      });
    },
  };
  return { deps, calls, slept };
}

async function seedEvents(env: ReturnType<typeof fakeEnv>['env']): Promise<void> {
  await runScheduled(env, fakeDeps(good).deps, EONET_SLOT, CRON);
  clearMemo();
}

describe('EONET retry on HTTP 429 and timeout', () => {
  it('waits 20 s on each EONET attempt', async () => {
    const { env } = fakeEnv();
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    try {
      const result = await runJob('eonet', env, fakeDeps(good).deps);
      expect(result).toMatchObject({ job: 'eonet', ok: true });
      expect(timeout).toHaveBeenCalledExactlyOnceWith(EONET_TIMEOUT_MS);
      expect(EONET_TIMEOUT_MS).toBe(20_000);
    } finally {
      timeout.mockRestore();
    }
  });

  it('retries HTTP 429 after the Retry-After wait and stores fresh events (AC-1)', async () => {
    const { env, store } = fakeEnv();
    const { deps, calls, slept } = eonetAttempts([{ status: 429, retryAfter: '8' }, { ok: true }]);
    expect(await runJob('eonet', env, deps)).toMatchObject({ job: 'eonet', ok: true });
    expect(slept).toEqual([8000]);
    expect(calls).toEqual([EONET_URL, EONET_URL]);

    const envelope = EarthEventsEnvelopeSchema.parse(JSON.parse(store.get(KV_KEYS.earthEvents)!));
    expect(envelope.fetchedAt).toBe(LATER);
    expect(envelope.staleAfter).toBe('2026-12-12T15:30:00.000Z'); // 2 x 2 h + 30 min later
    const summary = JSON.parse(store.get(KV_KEYS.summary)!) as SummaryData;
    expect(summary.earth?.fetchedAt).toBe(LATER);
    expect(summary.earth?.staleAfter).toBe(envelope.staleAfter);
  });

  it.each([
    ['no Retry-After header', undefined, 6000],
    ['Retry-After: 120', '120', 20_000],
    ['Retry-After: 0', '0', 2000],
    ['an unreadable Retry-After', 'soon', 6000],
  ] as const)(
    'retries HTTP 429 with %s, clamped to 2–20 s (AC-2)',
    async (_label, retryAfter, wait) => {
      const { env, store } = fakeEnv();
      const first: Attempt =
        retryAfter === undefined ? { status: 429 } : { status: 429, retryAfter };
      const { deps, calls, slept } = eonetAttempts([first, { ok: true }]);
      expect(await runJob('eonet', env, deps)).toMatchObject({ ok: true });
      expect(slept).toEqual([wait]);
      expect(calls).toHaveLength(2);
      expect(store.has(KV_KEYS.earthEvents)).toBe(true);
    },
  );

  it('retries a timeout once, then succeeds (AC-3)', async () => {
    const { env, store } = fakeEnv();
    const { deps, calls, slept } = eonetAttempts([{ timeout: true }, { ok: true }]);
    expect(await runJob('eonet', env, deps)).toMatchObject({ ok: true });
    expect(slept).toEqual([6000]);
    expect(calls).toHaveLength(2);
    expect(JSON.parse(store.get(KV_KEYS.earthEvents)!)).toMatchObject({ fetchedAt: LATER });
  });

  it('stops after two HTTP 429 answers and leaves stored events untouched (AC-3)', async () => {
    const { env, store } = fakeEnv();
    await seedEvents(env);
    const before = new Map(store);
    const { deps, calls, slept } = eonetAttempts([{ status: 429 }, { status: 429 }]);
    await expect(refreshEonet(env, deps)).rejects.toSatisfy(
      (err: unknown) => err instanceof UpstreamHttpError && err.message.includes('429'),
    );
    expect(calls).toHaveLength(2);
    expect(slept).toEqual([6000]);
    expect(store).toEqual(before);
  });

  it.each([404, 400])('fails fast on HTTP %s without retrying (AC-4)', async (status) => {
    const { env, store } = fakeEnv();
    await seedEvents(env);
    const before = new Map(store);
    const { deps, calls, slept } = eonetAttempts([{ status, body: 'No' }]);
    await expect(refreshEonet(env, deps)).rejects.toBeInstanceOf(UpstreamHttpError);
    expect(calls).toHaveLength(1);
    expect(slept).toEqual([]);
    expect(store).toEqual(before);
  });
});

describe('Earth photo refresh', () => {
  it('copies the newest photos into KV, a few per run, until it has the whole day', async () => {
    const { env, store, files } = fakeEnv();
    const first = fakeDeps(good);
    expect(await runScheduled(env, first.deps, EPIC_SLOT, CRON)).toMatchObject({
      job: 'epic',
      ok: true,
    });
    expect(first.calls[0]).toBe(LIST);
    expect(first.calls).toHaveLength(1 + EPIC_PHOTOS_PER_RUN);
    expect(first.calls).toContain(
      `${EPIC}/archive/natural/2026/12/10/jpg/epic_1b_20261210214500.jpg`,
    );

    // The newest six, listed oldest first, each with its bytes stored.
    let photos = photosIn(store);
    expect(photos).toHaveLength(6);
    expect(photos.at(-1)).toMatchObject({
      id: 'epic_1b_20261210214500',
      takenAt: '2026-12-10T21:40:12.000Z',
      bytes: photo.byteLength,
    });
    for (const p of photos) expect(files.has(KV_KEYS.earthPhotoImage + p.id)).toBe(true);

    clearMemo();
    await runScheduled(env, fakeDeps(good).deps, EPIC_SLOT + 10_800_000, CRON);
    clearMemo();
    const third = fakeDeps(good);
    await runScheduled(env, third.deps, EPIC_SLOT + 21_600_000, CRON);
    expect(third.calls).toHaveLength(2); // the list and the one photo still missing
    photos = photosIn(store);
    expect(photos).toHaveLength(13);
    expect(photos.map((p) => p.takenAt)).toEqual(photos.map((p) => p.takenAt).sort());

    // Nothing new: one call, and the "data as of" time still moves forward.
    clearMemo();
    const idle = fakeDeps(good, '2026-12-12T17:50:00.000Z');
    expect(await runScheduled(env, idle.deps, EPIC_SLOT + 32_400_000, CRON)).toMatchObject({
      ok: true,
    });
    expect(idle.calls).toEqual([LIST]);
    expect(JSON.parse(store.get(KV_KEYS.earthPhotos)!)).toMatchObject({
      fetchedAt: '2026-12-12T17:50:00.000Z',
    });
  });

  /** Three days of the same 13 frames, 39 photos in all, as EPIC lists them day by day. */
  const days = (): string[] => {
    const day = fixtureJson<{ image: string; date: string }[]>('epic/natural.json');
    return ['08', '09', '10'].map((dayOfMonth) =>
      JSON.stringify(
        day.map((e) => ({
          ...e,
          image: e.image.replace('20261210', `202612${dayOfMonth}`),
          date: e.date.replace('2026-12-10', `2026-12-${dayOfMonth}`),
        })),
      ),
    );
  };
  const retiredIn = (store: Map<string, string>): string[] =>
    (JSON.parse(store.get(KV_KEYS.earthPhotos)!) as Envelope<EarthPhotosData>).data.retired ?? [];
  const stored = (files: Map<string, ArrayBuffer>): string[] =>
    [...files.keys()].map((k) => k.slice(KV_KEYS.earthPhotoImage.length)).sort();

  it('keeps the newest 24 photos and deletes the rest a run after they leave the list', async () => {
    const { env, store, files, ops } = fakeEnv();
    const lists = days();
    const run = async (body: string): Promise<void> => {
      clearMemo();
      await runScheduled(env, fakeDeps({ ...good, [LIST]: { body } }).deps, 0, 'job:epic');
    };
    for (const body of lists) for (let i = 0; i < 3; i++) await run(body);

    const photos = photosIn(store);
    expect(photos).toHaveLength(24);
    expect(photos[0]!.takenAt.slice(0, 10)).toBe('2026-12-09');
    // The ones that left the list in the last run are still stored, for pages
    // that loaded the list before it; the ones before them have gone.
    const retired = retiredIn(store);
    expect(retired.length).toBeGreaterThan(0);
    expect(stored(files)).toEqual([...photos.map((p) => p.id), ...retired].sort());
    expect(ops.delete).toBe(15 - retired.length);

    // The next run deletes them.
    await run(lists[2]!);
    expect(stored(files)).toEqual(photos.map((p) => p.id).sort());
    expect(ops.delete).toBe(15);
    expect(retiredIn(store)).toEqual([]);
  });

  it('a photo that cannot be deleted does not fail the run and is tried again', async () => {
    const { env, store, files } = fakeEnv();
    const lists = days();
    const run = async (body: string) => {
      clearMemo();
      return runScheduled(env, fakeDeps({ ...good, [LIST]: { body } }).deps, 0, 'job:epic');
    };
    for (const body of lists) for (let i = 0; i < 3; i++) await run(body);
    const retired = retiredIn(store);
    const realDelete = env.STW_CACHE.delete.bind(env.STW_CACHE);
    env.STW_CACHE.delete = async () => {
      throw new Error('KV unavailable');
    };
    const result = await run(lists[2]!);
    expect(result).toMatchObject({ ok: true });
    expect(result.detail).toContain(`${retired.length} old photos left to delete next time`);
    expect(retiredIn(store)).toEqual(retired);

    env.STW_CACHE.delete = realDelete;
    await run(lists[2]!);
    expect(retiredIn(store)).toEqual([]);
    expect(stored(files)).toEqual(
      photosIn(store)
        .map((p) => p.id)
        .sort(),
    );
  });

  it('lists a photo only once its bytes are stored', async () => {
    const { env, store, files } = fakeEnv();
    const notFound: Reply = { status: 404, body: 'Not Found' };
    const html: Reply = { body: '<html>Maintenance</html>'.repeat(200) };
    const { deps } = fakeDeps({
      ...good,
      'epic_1b_20261210214500.jpg': notFound,
      'epic_1b_20261210195658.jpg': html,
    });
    expect(await runScheduled(env, deps, EPIC_SLOT, CRON)).toMatchObject({ ok: true });
    const ids = photosIn(store).map((p) => p.id);
    expect(ids).toHaveLength(4);
    expect(ids).not.toContain('epic_1b_20261210214500');
    expect(ids).not.toContain('epic_1b_20261210195658');
    expect(files.size).toBe(4);
  });

  it.each<[string, Record<string, Reply>]>([
    ['EPIC is down (503)', { ...good, [LIST]: { status: 503, body: '' } }],
    ['the list is empty', { ...good, [LIST]: { body: '[]' } }],
    ['the list changed shape', { ...good, [LIST]: { body: '{"images":[]}' } }],
  ])('keeps the last good photos when %s', async (_label, replies) => {
    const { env, store, files } = fakeEnv();
    await runScheduled(env, fakeDeps(good).deps, EPIC_SLOT, CRON);
    const before = new Map(store);
    const filesBefore = new Map(files);
    clearMemo();
    const later = fakeDeps(replies, '2026-12-12T11:00:00.000Z');
    const result = await runScheduled(env, later.deps, EPIC_SLOT + 10_800_000, CRON);
    expect(result.ok).toBe(false);
    expect(store).toEqual(before);
    expect(files).toEqual(filesBefore);
  });
});

describe('Earth photos that cannot be copied', () => {
  it.each<[string, Reply]>([
    ['no image can be downloaded', { status: 500, body: '' }],
    ['the images are not JPEGs', { body: 'x'.repeat(5000) }],
  ])('fail a first run, which has nothing to show, when %s', async (_label, image) => {
    const { env, store, files } = fakeEnv();
    const result = await runScheduled(
      env,
      fakeDeps({ ...good, [IMAGES]: image }).deps,
      EPIC_SLOT,
      CRON,
    );
    expect(result).toMatchObject({ ok: false, detail: expect.stringContaining('none of 6') });
    expect(store.size).toBe(0);
    expect(files.size).toBe(0);
  });

  it('do not hold back the list once photos are held, and are tried again next run', async () => {
    const { env, store, files } = fakeEnv();
    await runScheduled(env, fakeDeps(good).deps, EPIC_SLOT, CRON);
    const held = photosIn(store).map((p) => p.id);
    const filesBefore = new Map(files);
    clearMemo();
    // The seven frames still missing all fail, as one broken image would every run.
    const later = '2026-12-12T11:00:00.000Z';
    const broken = fakeDeps({ ...good, [IMAGES]: { status: 404, body: '' } }, later);
    expect(await runScheduled(env, broken.deps, EPIC_SLOT + 10_800_000, CRON)).toEqual({
      job: 'epic',
      ok: true,
      detail: '0 new photos (6 could not be copied), 6 held',
    });
    // The list still names only photos whose bytes are stored, and is fresh.
    expect(photosIn(store).map((p) => p.id)).toEqual(held);
    expect(JSON.parse(store.get(KV_KEYS.earthPhotos)!)).toMatchObject({ fetchedAt: later });
    expect(files).toEqual(filesBefore);

    // Once the images download again, the missing frames arrive.
    clearMemo();
    await runScheduled(env, fakeDeps(good).deps, EPIC_SLOT + 21_600_000, CRON);
    expect(photosIn(store)).toHaveLength(12);
  });
});

describe('/api/earth routes', () => {
  it('answers "no data yet" before the first refresh', async () => {
    const { env } = fakeEnv();
    for (const path of ['/api/earth/events', '/api/earth/photos']) {
      const { res, body } = await get(env, path);
      expect(res.status).toBe(200);
      expect(body).toEqual({ ok: false, reason: 'no-data-yet' });
    }
  });

  it('serves the photo list, and each photo as a JPEG that caches for good', async () => {
    const { env, ops } = fakeEnv();
    await runScheduled(env, fakeDeps(good).deps, EPIC_SLOT, CRON);
    clearMemo();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const { res, body } = await get<ApiResponse<EarthPhotosData>>(env, '/api/earth/photos');
    expect(res.headers.get('cache-control')).toBe('public, max-age=300');
    if (!body.ok) throw new Error('expected data');
    const newest = body.payload.data.photos.at(-1)!;

    ops.get = 0;
    for (let i = 0; i < 5; i++) {
      const image = await handleApi(
        new Request(`https://site.test${earthPhotoPath(newest.id)}`),
        env,
      );
      expect(image.status).toBe(200);
      expect(image.headers.get('content-type')).toBe('image/jpeg');
      expect(image.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
      expect(new Uint8Array(await image.arrayBuffer())).toEqual(photo);
    }
    expect(ops.get).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('answers 404 for a photo it does not hold, and never looks up an odd name', async () => {
    const { env, ops } = fakeEnv();
    const missing = await get(env, '/api/earth/photo/epic_1b_20200101000000.jpg');
    expect(missing.res.status).toBe(404);
    expect(ops.get).toBe(1);
    for (const name of ['summary', 'v1%3Asummary', 'epic_1b_2026.jpg', '..%2F..%2Fx']) {
      expect((await get(env, `/api/earth/photo/${name}.jpg`)).res.status).toBe(404);
    }
    expect(ops.get).toBe(1);
  });
});
