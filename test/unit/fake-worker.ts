// Stand-ins for the Worker's outside world: an in-memory KV namespace that
// counts operations, and a fetch that answers from a table.
import type { Deps, Env, KvLike } from '../../src/worker/env.ts';
import { handleApi } from '../../src/worker/routes.ts';
import { FIXTURE_NOW } from './fixtures.ts';

export const JPL = 'https://jpl.test';
export const EONET = 'https://eonet.test';
export const EPIC = 'https://epic.test';
export const SWPC = 'https://swpc.test';
export const NASA_API = 'https://nasa-api.test';
export const NASA_SCIENCE = 'https://nasa-science.test';
export const CELESTRAK = 'https://celestrak.test';

export function fakeEnv() {
  /** JSON values, as the strings KV holds. */
  const store = new Map<string, string>();
  /** Binary values (photos). */
  const files = new Map<string, ArrayBuffer>();
  const ops = { get: 0, put: 0, delete: 0 };
  const kv = {
    get: async (key: string, type: 'json' | 'arrayBuffer') => {
      ops.get++;
      if (type === 'arrayBuffer') return files.get(key) ?? null;
      const v = store.get(key);
      return v === undefined ? null : (JSON.parse(v) as unknown);
    },
    put: async (key: string, value: string | ArrayBuffer) => {
      ops.put++;
      if (typeof value === 'string') store.set(key, value);
      else files.set(key, value);
    },
    delete: async (key: string) => {
      ops.delete++;
      store.delete(key);
      files.delete(key);
    },
  } as KvLike;
  const env: Env = {
    JPL_SSD_BASE: JPL,
    EONET_BASE: EONET,
    EPIC_BASE: EPIC,
    SWPC_BASE: SWPC,
    NASA_API_BASE: NASA_API,
    NASA_SCIENCE_BASE: NASA_SCIENCE,
    CELESTRAK_BASE: CELESTRAK,
    STW_CACHE: kv,
    ASSETS: {
      fetch: async () => new Response('asset', { headers: { 'content-type': 'text/plain' } }),
    },
  };
  return { env, store, files, ops };
}

export type Reply = { status?: number; body: string | Uint8Array } | Error;

/** A fetch that answers from a table of URL fragments, and records calls. */
export function fakeDeps(replies: Record<string, Reply>, now = FIXTURE_NOW) {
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
      return new Response(reply.body as BodyInit, { status: reply.status ?? 200 });
    },
  };
  return { deps, calls };
}

export const get = async <T>(env: Env, path: string) => {
  const res = await handleApi(new Request(`https://site.test${path}`), env);
  return { res, body: (await res.json()) as T };
};

export const CRON = '*/10 * * * *';
