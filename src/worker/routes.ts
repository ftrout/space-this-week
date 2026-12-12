import {
  KV_KEYS,
  type ApiResponse,
  type AsteroidsData,
  type Envelope,
  type SummaryData,
} from '../shared/types.ts';
import type { Env } from './env.ts';
import { readJson } from './kv.ts';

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
 * /api/* only reads KV. No route here may call an upstream API: visitor
 * traffic must never reach NASA or JPL.
 */
export async function handleApi(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return json({ ok: false, reason: 'method-not-allowed' }, 405);
  }
  const { pathname } = new URL(request.url);
  try {
    switch (pathname.replace(/\/$/, '')) {
      case '/api/asteroids':
        return await envelopeRoute<AsteroidsData>(env, KV_KEYS.asteroids);
      case '/api/summary': {
        const summary = (await readJson<SummaryData>(env, KV_KEYS.summary)) ?? {};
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
