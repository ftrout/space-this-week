import { readFileSync } from 'node:fs';
import { normalizeApodFeed } from '../../src/worker/sources/apod-feed.ts';
import { normalizeCad } from '../../src/worker/sources/cad.ts';
import { normalizeIssElements } from '../../src/worker/sources/celestrak.ts';
import { normalizeDonkiCme } from '../../src/worker/sources/donki.ts';
import { normalizeEonet } from '../../src/worker/sources/eonet.ts';
import { normalizeSentry } from '../../src/worker/sources/sentry.ts';
import { normalizeKp } from '../../src/worker/sources/swpc.ts';
import type {
  ApodData,
  AsteroidsData,
  CmeData,
  EarthEventsData,
  IssData,
  KpData,
} from '../../src/shared/types.ts';

const dir = new URL('../fixtures/', import.meta.url);

export const fixtureText = (path: string): string => readFileSync(new URL(path, dir), 'utf8');
export const fixtureBytes = (path: string): Uint8Array =>
  new Uint8Array(readFileSync(new URL(path, dir)));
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

/** The 30 days before the fixtures were recorded. */
export const EVENT_WINDOW = {
  windowStart: '2026-11-12T08:10:00.000Z',
  windowEnd: FIXTURE_NOW,
};

/** The recorded open events, normalized exactly as the Worker would. */
export function fixtureEvents(): EarthEventsData {
  return normalizeEonet(fixtureJson('eonet/events-open-30d.json'), EVENT_WINDOW);
}

/** When the two NOAA Kp fixtures were recorded: the "now" of the space weather tests. */
export const SPACE_NOW = '2026-12-12T19:40:00.000Z';

/** The days the eruption fixture was asked for. */
export const CME_WINDOW = {
  windowStart: '2026-12-05T00:00:00.000Z',
  windowEnd: '2026-12-13T00:00:00.000Z',
};

/** The recorded Kp index and forecast, normalized exactly as the Worker would. */
export function fixtureKp(): KpData {
  return normalizeKp({
    observed: fixtureJson('swpc/planetary-k-index.json'),
    forecast: fixtureJson('swpc/planetary-k-index-forecast.json'),
    previous: null,
    now: new Date(SPACE_NOW),
  });
}

/** The recorded week of eruptions, normalized exactly as the Worker would. */
export function fixtureEruptions(): CmeData {
  return normalizeDonkiCme(fixtureJson('donki/cme-7d.json'), CME_WINDOW);
}

/** The recorded 30 days of the picture of the day, normalized exactly as the Worker would. */
export function fixtureApod(): ApodData {
  return normalizeApodFeed(fixtureText('apod/feed.xml'));
}

/** The recorded orbit of the space station, normalized exactly as the Worker would. */
export function fixtureIss(): IssData {
  return normalizeIssElements(fixtureJson('celestrak/iss.json'), new Date(SPACE_NOW));
}
