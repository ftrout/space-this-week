/** The part of Workers KV we use. Small on purpose so tests can fake it. */
export interface KvLike {
  get(key: string, type: 'json'): Promise<unknown>;
  get(key: string, type: 'arrayBuffer'): Promise<ArrayBuffer | null>;
  put(key: string, value: string | ArrayBuffer): Promise<void>;
  delete(key: string): Promise<void>;
}

/** Bindings and variables from wrangler.jsonc, .dev.vars and secrets. */
export interface Env {
  STW_CACHE: KvLike;
  /** Base URL of JPL's Solar System Dynamics APIs (cad.api, sentry.api). */
  JPL_SSD_BASE: string;
  /** Base URL of NASA's Earth Observatory Natural Event Tracker. */
  EONET_BASE: string;
  /** Base URL of NASA's EPIC camera site (photo list and image archive). */
  EPIC_BASE: string;
  /** Base URL of NOAA's Space Weather Prediction Center data service. */
  SWPC_BASE: string;
  /** Base URL of api.nasa.gov (DONKI). */
  NASA_API_BASE: string;
  /** Base URL of NASA's science site, which serves the picture-of-the-day feed. */
  NASA_SCIENCE_BASE: string;
  /** Base URL of CelesTrak, which serves the space station's orbit. */
  CELESTRAK_BASE: string;
  /**
   * api.nasa.gov key, a secret. Only the eruption list (DONKI) needs it.
   * Without one the job uses DEMO_KEY, which allows about 10 calls an hour.
   */
  NASA_API_KEY?: string;
  /**
   * Git commit of the deployed build, set with `wrangler deploy --var`.
   * Local runs and a missing value fall back to `dev`.
   */
  COMMIT_SHA?: string;
  /** Static frontend. Present when wrangler.jsonc binds assets as ASSETS. */
  ASSETS?: { fetch: (request: Request) => Promise<Response> };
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
