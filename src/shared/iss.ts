// The space station in words and simple numbers: things that follow from the
// orbit's elements without running the orbit model. No DOM, no zod, and no
// satellite.js, so the Worker can use it for the home page's sentence.
import type { IssData } from './types.ts';

/** What we call it. CelesTrak's catalogue says "ISS (ZARYA)", after its first module. */
export const ISS_NAME = 'International Space Station';

/** Its number in the satellite catalogue. */
export const ISS_CATALOG_NUMBER = 25544;

/** Minutes for one lap of the Earth. */
export const orbitMinutes = (data: IssData): number => 1440 / data.elements.MEAN_MOTION;

/** Laps of the Earth in 24 hours. */
export const lapsPerDay = (data: IssData): number => data.elements.MEAN_MOTION;

/** Hours since the orbit was measured (the elements' epoch), never negative. */
export const elementsAgeHours = (data: IssData, nowMs: number): number =>
  Math.max(0, (nowMs - Date.parse(data.epoch)) / 3_600_000);

/**
 * After this long without new elements the page says the position may be
 * off: the station's orbit is nudged by thin air and by engine firings, and
 * a prediction from old numbers slowly drifts along the track.
 */
export const ISS_ELEMENTS_OLD_AFTER_HOURS = 72;

export const elementsAreOld = (data: IssData, nowMs: number): boolean =>
  elementsAgeHours(data, nowMs) > ISS_ELEMENTS_OLD_AFTER_HOURS;

/**
 * Hours after the last successful CelesTrak refresh before the pages call
 * the orbit stale. A saved orbit stays useful for tracking and sightings
 * through a day-long outage; the separate 72-hour warning still covers an
 * orbit that itself is getting old.
 */
export const ISS_STALE_AFTER_HOURS = 24;

/** `staleAfter` for an ISS fetch at `fetchedAt`. */
export function issStaleAfter(fetchedAt: Date | string): string {
  const ms = typeof fetchedAt === 'string' ? Date.parse(fetchedAt) : fetchedAt.getTime();
  return new Date(ms + ISS_STALE_AFTER_HOURS * 3_600_000).toISOString();
}

/**
 * The home page's sentence. Written by the Worker, which does not track
 * where the station is from second to second, so it gives the rhythm of the
 * orbit and leaves "where is it now" to the page.
 */
export function issSummaryHeadline(data: IssData): string {
  const minutes = Math.round(orbitMinutes(data));
  const laps = lapsPerDay(data).toFixed(1);
  return `The ${ISS_NAME} is circling the Earth once every ${minutes} minutes. That is ${laps} laps a day.`;
}
