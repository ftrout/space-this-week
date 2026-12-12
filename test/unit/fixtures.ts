import { readFileSync } from 'node:fs';
import { normalizeCad } from '../../src/worker/sources/cad.ts';
import { normalizeSentry } from '../../src/worker/sources/sentry.ts';
import type { AsteroidsData } from '../../src/shared/types.ts';

const dir = new URL('../fixtures/', import.meta.url);

export const fixtureText = (path: string): string => readFileSync(new URL(path, dir), 'utf8');
export const fixtureJson = <T = unknown>(path: string): T => JSON.parse(fixtureText(path)) as T;

/** The fixtures were recorded for this window. */
export const WINDOW = {
  windowStart: '2026-12-12T00:00:00.000Z',
  windowEnd: '2026-12-19T00:00:00.000Z',
};
/** A moment inside the fixture window, for anything that needs "now". */
export const FIXTURE_NOW = '2026-12-12T08:10:00.000Z';

/** The recorded week, normalized exactly as the Worker would. */
export function fixtureAsteroids(): AsteroidsData {
  return normalizeCad({
    all: fixtureJson('cad/window.json'),
    hazardous: fixtureJson('cad/window-pha.json'),
    sentry: new Set(normalizeSentry(fixtureText('sentry/summary-trimmed.json')).designations),
    ...WINDOW,
  });
}
