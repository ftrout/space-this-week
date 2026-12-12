/** The part of Workers KV we use. Small on purpose so tests can fake it. */
export interface KvLike {
  get(key: string, type: 'json'): Promise<unknown>;
  put(key: string, value: string): Promise<void>;
}

/** Bindings and variables from wrangler.jsonc, .dev.vars and secrets. */
export interface Env {
  STW_CACHE: KvLike;
  /** Base URL of JPL's Solar System Dynamics APIs (cad.api, sentry.api). */
  JPL_SSD_BASE: string;
  /** api.nasa.gov key. Unused by the asteroid tracker. */
  NASA_API_KEY?: string;
}

/** Things a job needs from the outside world, injectable for tests. */
export interface Deps {
  fetch: typeof fetch;
  now: () => Date;
}

export const realDeps: Deps = {
  fetch: (input, init) => fetch(input, init),
  now: () => new Date(),
};
