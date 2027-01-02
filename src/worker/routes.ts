import { issStaleAfter } from '../shared/iss.ts';
import {
  EarthPhotoSchema,
  KV_KEYS,
  type ApiResponse,
  type ApodData,
  type IssData,
  type AsteroidsData,
  type CmeData,
  type EarthEventsData,
  type EarthPhotosData,
  type Envelope,
  type KpData,
  type SummaryData,
} from '../shared/types.ts';
import type { Env } from './env.ts';
import { readBytes, readJson } from './kv.ts';

/** Browsers and the edge may reuse a good answer for 5 minutes. */
const CACHE_OK = 'public, max-age=300';

const json = (body: unknown, status = 200, cache = 'no-store'): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': cache,
      'x-content-type-options': 'nosniff',
    },
  });

/** A cached envelope, or a typed "nothing yet" answer. Never an error page. */
async function envelopeRoute<T>(env: Env, key: string): Promise<Response> {
  const payload = await readJson<Envelope<T>>(env, key);
  const body: ApiResponse<T> = payload
    ? { ok: true, payload }
    : { ok: false, reason: 'no-data-yet' };
  return json(body, 200, payload ? CACHE_OK : 'no-store');
}

/**
 * Serve the 24-hour ISS window even when KV still holds the old 6.5-hour
 * value. A copy is returned: the in-isolate memo must keep the stored object.
 */
const withIssWindow = <T extends { fetchedAt: string; staleAfter: string }>(value: T): T => ({
  ...value,
  staleAfter: issStaleAfter(value.fetchedAt),
});

async function issRoute(env: Env): Promise<Response> {
  const payload = await readJson<Envelope<IssData>>(env, KV_KEYS.iss);
  const served = payload ? withIssWindow(payload) : null;
  const body: ApiResponse<IssData> = served
    ? { ok: true, payload: served }
    : { ok: false, reason: 'no-data-yet' };
  return json(body, 200, served ? CACHE_OK : 'no-store');
}

const PHOTO_PATH = /^\/api\/earth\/photo\/([^/]+)\.jpg$/;

/** A stored Earth photo. Its name never points at different bytes, so it caches for good. */
async function photoRoute(env: Env, id: string): Promise<Response> {
  const bytes = EarthPhotoSchema.shape.id.safeParse(id).success
    ? await readBytes(env, KV_KEYS.earthPhotoImage + id)
    : null;
  if (!bytes) return json({ ok: false, reason: 'not-found' }, 404);
  return new Response(bytes, {
    headers: {
      'content-type': 'image/jpeg',
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    },
  });
}

/**
 * /api/* only reads KV. No route here may call an upstream API: visitor
 * traffic must never reach NASA or JPL.
 */
export async function handleApi(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return json({ ok: false, reason: 'method-not-allowed' }, 405);
  }
  const { pathname } = new URL(request.url);
  try {
    const photo = PHOTO_PATH.exec(pathname);
    if (photo) return await photoRoute(env, photo[1]!);
    switch (pathname.replace(/\/$/, '')) {
      case '/api/asteroids':
        return await envelopeRoute<AsteroidsData>(env, KV_KEYS.asteroids);
      case '/api/earth/events':
        return await envelopeRoute<EarthEventsData>(env, KV_KEYS.earthEvents);
      case '/api/earth/photos':
        return await envelopeRoute<EarthPhotosData>(env, KV_KEYS.earthPhotos);
      case '/api/space-weather/kp':
        return await envelopeRoute<KpData>(env, KV_KEYS.spaceWeatherKp);
      case '/api/space-weather/eruptions':
        return await envelopeRoute<CmeData>(env, KV_KEYS.spaceWeatherCme);
      case '/api/apod':
        return await envelopeRoute<ApodData>(env, KV_KEYS.apod);
      case '/api/iss':
        return await issRoute(env);
      case '/api/summary': {
        const stored = (await readJson<SummaryData>(env, KV_KEYS.summary)) ?? {};
        const summary =
          stored.iss === undefined ? stored : { ...stored, iss: withIssWindow(stored.iss) };
        const empty = Object.keys(summary).length === 0;
        return json({ ok: true, summary }, 200, empty ? 'no-store' : CACHE_OK);
      }
      default:
        return json({ ok: false, reason: 'not-found' }, 404);
    }
  } catch (err) {
    console.error(JSON.stringify({ event: 'api', pathname, error: String(err) }));
    const body: ApiResponse<never> = { ok: false, reason: 'unavailable' };
    return json(body, 503);
  }
}
