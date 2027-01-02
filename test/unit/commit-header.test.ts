import { describe, expect, it } from 'vitest';
import {
  COMMIT_FALLBACK as HEADERS_FALLBACK,
  commitHeaderValue,
  headersFile,
} from '../../scripts/write-commit-headers.ts';
import { COMMIT_FALLBACK, commitSha, handleFetch } from '../../src/worker/fetch.ts';
import { fakeEnv } from './fake-worker.ts';

const SHA = 'e4420a686f0a1a5251ca945da6329c4c7ae2548b';

describe('X-Commit header', () => {
  it('puts the injected commit on API and Worker-served responses', async () => {
    const { env } = fakeEnv();
    env.COMMIT_SHA = SHA;

    const api = await handleFetch(new Request('https://site.test/api/summary'), env);
    expect(api.status).toBe(200);
    expect(api.headers.get('X-Commit')).toBe(SHA);

    const page = await handleFetch(new Request('https://site.test/asteroids'), env);
    expect(page.status).toBe(200);
    expect(await page.text()).toBe('asset');
    expect(page.headers.get('X-Commit')).toBe(SHA);
  });

  it('falls back to dev when COMMIT_SHA is unset or blank', async () => {
    const { env } = fakeEnv();
    expect(commitSha(env)).toBe(COMMIT_FALLBACK);

    const unset = await handleFetch(new Request('https://site.test/'), env);
    expect(unset.headers.get('X-Commit')).toBe('dev');

    env.COMMIT_SHA = '   ';
    const blank = await handleFetch(new Request('https://site.test/api/summary'), env);
    expect(blank.headers.get('X-Commit')).toBe('dev');
  });

  it('writes the same commit into dist/_headers for static responses', async () => {
    expect(commitHeaderValue(SHA)).toBe(SHA);
    expect(commitHeaderValue(undefined)).toBe(HEADERS_FALLBACK);
    expect(commitHeaderValue('  ')).toBe('dev');
    expect(headersFile(SHA)).toBe(`/*\n  X-Commit: ${SHA}\n`);
    expect(headersFile('dev')).toBe('/*\n  X-Commit: dev\n');
  });
});
