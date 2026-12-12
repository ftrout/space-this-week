import type { Env } from './env.ts';

// A copy of each value is kept in the isolate for a minute, so a burst of
// visitors costs one KV read, not one each (the free plan has 100,000 a day).
const MEMO_MS = 60_000;
const memo = new Map<string, { at: number; value: unknown }>();

/** Read a JSON value we wrote earlier. Validated on write, trusted on read. */
export async function readJson<T>(env: Env, key: string, nowMs = Date.now()): Promise<T | null> {
  const hit = memo.get(key);
  if (hit && nowMs - hit.at < MEMO_MS) return hit.value as T | null;
  const value = await env.STW_CACHE.get(key, 'json');
  memo.set(key, { at: nowMs, value });
  return value as T | null;
}

/** Write a value that has already passed its zod schema. */
export async function writeJson(env: Env, key: string, value: unknown): Promise<void> {
  await env.STW_CACHE.put(key, JSON.stringify(value));
  memo.delete(key);
}

/** Tests share one module instance; this resets the in-memory copy. */
export const clearMemo = (): void => memo.clear();
