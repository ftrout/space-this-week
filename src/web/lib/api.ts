// The only place the frontend talks to the network: our own /api/* routes.
// The browser never calls NASA or JPL and never sees an API key.
import type { ApiResponse, Envelope, SummaryData } from '../../shared/types.ts';
import { storage } from './prefs.ts';

const TIMEOUT_MS = 8000;

export interface Loaded<T> {
  /** The data, or null if we have never managed to load any. */
  payload: Envelope<T> | null;
  /**
   * "network": fresh from our API. "device": the API could not be reached or
   * had nothing, so this is the copy saved on this device last time.
   */
  from: 'network' | 'device' | 'none';
}

async function getJson<T>(path: string): Promise<T> {
  // Not AbortSignal.timeout: Safari has it only from version 16.
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(path, {
      headers: { accept: 'application/json' },
      signal: abort.signal,
    });
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Load a feature's cached data. Never throws: when the API is unreachable or
 * empty we fall back to the last copy saved on this device, so the page
 * always has something real to show with its "data as of" time.
 */
export async function loadFeature<T>(path: string): Promise<Loaded<T>> {
  const key = `stw.cache.${path}`;
  try {
    const body = await getJson<ApiResponse<T>>(path);
    if (body.ok) {
      storage.write(key, JSON.stringify(body.payload));
      return { payload: body.payload, from: 'network' };
    }
  } catch {
    // Offline, timed out, or the Worker is unavailable: use the saved copy.
  }
  try {
    const saved = storage.read(key);
    if (saved) return { payload: JSON.parse(saved) as Envelope<T>, from: 'device' };
  } catch {
    // A corrupt saved copy is the same as none.
  }
  return { payload: null, from: 'none' };
}

/** Headlines for the home page. An empty object when nothing is available. */
export async function loadSummary(): Promise<{ summary: SummaryData; fromDevice: boolean }> {
  const key = 'stw.cache./api/summary';
  try {
    const body = await getJson<{ ok: boolean; summary?: SummaryData }>('/api/summary');
    if (body.ok && body.summary && Object.keys(body.summary).length > 0) {
      storage.write(key, JSON.stringify(body.summary));
      return { summary: body.summary, fromDevice: false };
    }
  } catch {
    // Fall through to the saved copy.
  }
  try {
    const saved = storage.read(key);
    if (saved) return { summary: JSON.parse(saved) as SummaryData, fromDevice: true };
  } catch {
    // Ignore a corrupt saved copy.
  }
  return { summary: {}, fromDevice: false };
}
