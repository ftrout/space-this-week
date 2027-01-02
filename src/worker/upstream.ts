import type { Deps } from './env.ts';

const TIMEOUT_MS = 12_000;
const USER_AGENT = 'space-this-week (open source; Cloudflare Worker cache refresh)';

/** One extra try after HTTP 429 or a timeout. Other jobs leave this off. */
export interface RetryOnce {
  retryOnce: true;
}

const RETRY_AFTER_MIN_MS = 2_000;
const RETRY_AFTER_MAX_MS = 20_000;
const RETRY_AFTER_DEFAULT_MS = 6_000;

export class UpstreamHttpError extends Error {
  override name = 'UpstreamHttpError';
  /** Set when the failure was an HTTP status, so a retry can tell 429 from the rest. */
  readonly status?: number;
  /** True when the request ran out of time. */
  readonly timedOut: boolean;
  /** Raw `Retry-After` header, if the server sent one. */
  readonly retryAfter: string | null;

  constructor(
    message: string,
    extra: { status?: number; timedOut?: boolean; retryAfter?: string | null } = {},
  ) {
    super(message);
    this.status = extra.status;
    this.timedOut = extra.timedOut ?? false;
    this.retryAfter = extra.retryAfter ?? null;
  }
}

/**
 * Milliseconds to wait after HTTP 429. A numeric `Retry-After` is clamped to
 * 2–20 s; anything missing or unreadable waits 6 s.
 */
export function retryWaitMs(retryAfter: string | null): number {
  if (retryAfter === null || retryAfter.trim() === '') return RETRY_AFTER_DEFAULT_MS;
  const seconds = Number(retryAfter);
  if (!Number.isFinite(seconds)) return RETRY_AFTER_DEFAULT_MS;
  return Math.min(RETRY_AFTER_MAX_MS, Math.max(RETRY_AFTER_MIN_MS, Math.round(seconds * 1000)));
}

const canRetry = (err: unknown): err is UpstreamHttpError =>
  err instanceof UpstreamHttpError && (err.status === 429 || err.timedOut);

/**
 * GET a URL and return the body text. Throws on timeout or a non-2xx status.
 * A timeout says how long it waited, so the logs show whether a source is slow.
 *
 * With `retryOnce`, HTTP 429 and a timeout get one more try after a wait.
 * Every other failure, and every call that does not ask for a retry, still
 * fails on the first attempt.
 */
export async function fetchText(
  deps: Deps,
  url: string,
  accept = 'application/json',
  timeoutMs = TIMEOUT_MS,
  retry?: RetryOnce,
): Promise<string> {
  const once = () => fetchTextOnce(deps, url, accept, timeoutMs);
  if (!retry?.retryOnce) return once();
  try {
    return await once();
  } catch (err) {
    if (!canRetry(err)) throw err;
    const wait = err.timedOut ? RETRY_AFTER_DEFAULT_MS : retryWaitMs(err.retryAfter);
    await deps.sleep(wait);
    return await once();
  }
}

async function fetchTextOnce(
  deps: Deps,
  url: string,
  accept: string,
  timeoutMs: number,
): Promise<string> {
  try {
    const res = await deps.fetch(url, {
      headers: { accept, 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      throw new UpstreamHttpError(`HTTP ${res.status} from ${new URL(url).host}`, {
        status: res.status,
        retryAfter: res.headers.get('retry-after'),
      });
    }
    return await res.text();
  } catch (err) {
    if (err instanceof Error && err.name === 'TimeoutError') {
      throw new UpstreamHttpError(
        `No answer from ${new URL(url).host} within ${timeoutMs / 1000} s`,
        { timedOut: true },
      );
    }
    throw err;
  }
}

/** GET a binary file. Throws on timeout, a non-2xx status, or an oversized body. */
export async function fetchBytes(deps: Deps, url: string, maxBytes: number): Promise<ArrayBuffer> {
  const res = await deps.fetch(url, {
    headers: { 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new UpstreamHttpError(`HTTP ${res.status} from ${new URL(url).host}`);
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > maxBytes) throw new UpstreamHttpError(`File from ${new URL(url).host} is too big`);
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > maxBytes) {
    throw new UpstreamHttpError(`File from ${new URL(url).host} is too big`);
  }
  return bytes;
}

/** GET a URL and parse it as JSON, whatever Content-Type the server claims. */
export async function fetchJson(
  deps: Deps,
  url: string,
  timeoutMs = TIMEOUT_MS,
  retry?: RetryOnce,
): Promise<unknown> {
  const text = await fetchText(deps, url, 'application/json', timeoutMs, retry);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new UpstreamHttpError(`Body from ${new URL(url).host} is not JSON`);
  }
}
