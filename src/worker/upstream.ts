import type { Deps } from './env.ts';

const TIMEOUT_MS = 12_000;
const USER_AGENT = 'space-this-week (open source; Cloudflare Worker cache refresh)';

export class UpstreamHttpError extends Error {
  override name = 'UpstreamHttpError';
}

/** GET a URL and return the body text. Throws on timeout or a non-2xx status. */
export async function fetchText(
  deps: Deps,
  url: string,
  accept = 'application/json',
): Promise<string> {
  const res = await deps.fetch(url, {
    headers: { accept, 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new UpstreamHttpError(`HTTP ${res.status} from ${new URL(url).host}`);
  return res.text();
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
export async function fetchJson(deps: Deps, url: string): Promise<unknown> {
  const text = await fetchText(deps, url);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new UpstreamHttpError(`Body from ${new URL(url).host} is not JSON`);
  }
}
