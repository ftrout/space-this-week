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

// Stored photos never change, so the isolate keeps the last few it served.
const MAX_FILES_HELD = 32;
const files = new Map<string, ArrayBuffer>();

/** Read a binary value (a stored photo). */
export async function readBytes(env: Env, key: string): Promise<ArrayBuffer | null> {
  const held = files.get(key);
  if (held) return held;
  const bytes = await env.STW_CACHE.get(key, 'arrayBuffer');
  if (bytes) {
    if (files.size >= MAX_FILES_HELD) files.delete(files.keys().next().value!);
    files.set(key, bytes);
  }
  return bytes;
}

export async function writeBytes(env: Env, key: string, bytes: ArrayBuffer): Promise<void> {
  await env.STW_CACHE.put(key, bytes);
}

export async function remove(env: Env, key: string): Promise<void> {
  await env.STW_CACHE.delete(key);
  memo.delete(key);
  files.delete(key);
}

/** Tests share one module instance; this resets the in-memory copies. */
export const clearMemo = (): void => {
  memo.clear();
  files.clear();
};
