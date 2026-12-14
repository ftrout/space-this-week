// Words for the Earth page that both the Worker (headline) and the site use.
import { stormClass } from './compare.ts';
import { MS_PER_DAY } from './constants.ts';
import { interpolate } from './geo.ts';
import type { EarthEvent, EarthEventsData, EventCategory } from './types.ts';
import { descending } from './order.ts';

/**
 * Where the browser loads a stored photo from. It lives here, not beside the
 * schemas, because the browser must not import zod.
 */
export const earthPhotoPath = (id: string): string => `/api/earth/photo/${id}.jpg`;

/** Display order: the things that move and change fastest come first. */
export const CATEGORY_ORDER: readonly EventCategory[] = ['storm', 'volcano', 'iceberg', 'wildfire'];

export const CATEGORY_LABEL: Record<EventCategory, { one: string; many: string }> = {
  storm: { one: 'Severe storm', many: 'Severe storms' },
  volcano: { one: 'Volcano', many: 'Volcanoes' },
  iceberg: { one: 'Iceberg', many: 'Icebergs' },
  wildfire: { one: 'Fire', many: 'Fires' },
};

export function countByCategory(events: readonly EarthEvent[]): Record<EventCategory, number> {
  const counts: Record<EventCategory, number> = { storm: 0, volcano: 0, iceberg: 0, wildfire: 0 };
  for (const e of events) counts[e.category]++;
  return counts;
}

/**
 * The name people would use: "Tropical Cyclone Bertrand", "Planned burn,
 * Leslie, Kentucky". Fire reports carry internal names ("RED - Left Fork RX"),
 * so fires are named by where they are.
 */
export function eventTitle(e: EarthEvent): string {
  if (e.category === 'wildfire') {
    const kind = e.planned ? 'Planned burn' : 'Wildfire';
    return e.place ? `${kind}, ${e.place}` : `${kind} ${e.name}`;
  }
  return e.title;
}

/**
 * The short name for a label on the globe: "Bertrand", "A81", "Krakatau", and
 * for a fire the place, because fire reports carry internal names.
 */
export const shortName = (e: EarthEvent): string =>
  e.category === 'wildfire' ? (e.place ?? e.name) : e.name;

/** True when every fire on the list came from the US reporting system. */
export const firesAreUsOnly = (events: readonly EarthEvent[]): boolean =>
  events.filter((e) => e.category === 'wildfire').every((e) => e.reportedBy.name.includes('US '));

const list = (parts: string[]): string =>
  parts.length <= 1
    ? (parts[0] ?? '')
    : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** "NASA is tracking 42 natural events on Earth right now: 2 severe storms, \u2026" */
export function earthHeadline(data: EarthEventsData): string {
  const c = countByCategory(data.events);
  const us = c.wildfire > 0 && firesAreUsOnly(data.events) ? ' in the US' : '';
  const parts = [
    c.storm && count(c.storm, 'severe storm', 'severe storms'),
    c.volcano && count(c.volcano, 'active volcano', 'active volcanoes'),
    c.iceberg && count(c.iceberg, 'large iceberg', 'large icebergs'),
    c.wildfire && count(c.wildfire, 'fire', 'fires') + us,
  ].filter((p): p is string => !!p);
  const n = data.events.length;
  // A quiet list gets a sentence too, not "tracking 0 natural events: ."
  if (n === 0) return 'NASA is not tracking any storms, volcanoes, icebergs or fires right now.';
  return `NASA is tracking ${count(n, 'natural event', 'natural events')} on Earth right now: ${list(parts)}.`;
}

// --- Where an event is at a moment on the timeline --------------------------

export interface EventMoment {
  lat: number;
  lon: number;
  /** Wind (storms) or area (icebergs) reported nearest before that moment. */
  value: number | null;
}

/**
 * Position of an event at a moment, or null if it had not been reported yet.
 * Storms and icebergs move along their recorded track; everything else stays put.
 */
export function eventAt(e: EarthEvent, ms: number): EventMoment | null {
  if (ms < Date.parse(e.startedAt)) return null;
  const { track } = e;
  const last = track.at(-1);
  if (!last || ms >= Date.parse(last.at)) {
    return { lat: e.lat, lon: e.lon, value: e.category === 'storm' ? e.windKmh : e.areaKm2 };
  }
  // The stored track may begin after the event did (only recent points are kept).
  const first = track[0]!;
  if (ms <= Date.parse(first.at)) return { lat: first.lat, lon: first.lon, value: first.value };
  let i = 1;
  while (Date.parse(track[i]!.at) < ms) i++;
  const a = track[i - 1]!;
  const b = track[i]!;
  const span = Date.parse(b.at) - Date.parse(a.at);
  const t = span > 0 ? (ms - Date.parse(a.at)) / span : 1;
  const value = a.value !== null && b.value !== null ? a.value + (b.value - a.value) * t : a.value;
  return { ...interpolate(a, b, t), value: value === null ? null : Math.round(value) };
}

// --- Superlatives -------------------------------------------------------------

export type EarthSuperlative = 'strongestStorm' | 'largestIceberg' | 'largestFire';

export const EARTH_SUPERLATIVE_LABEL: Record<EarthSuperlative, string> = {
  strongestStorm: 'Strongest storm right now',
  largestIceberg: 'Largest iceberg tracked',
  largestFire: 'Largest fire listed',
};

export type EarthSuperlatives = Record<EarthSuperlative, EarthEvent | null>;

/** The number an event is ranked by within its category, if it has one. */
export const magnitudeOf = (e: EarthEvent): number | null =>
  e.category === 'storm' ? e.windKmh : e.areaKm2;

const top = (events: readonly EarthEvent[], category: EventCategory): EarthEvent | null => {
  let winner: EarthEvent | null = null;
  for (const e of events) {
    const m = e.category === category ? magnitudeOf(e) : null;
    if (m !== null && (winner === null || m > magnitudeOf(winner)!)) winner = e;
  }
  return winner;
};

/** A superlative needs something to be compared with: a lone storm is not "the strongest". */
export function findEarthSuperlatives(events: readonly EarthEvent[]): EarthSuperlatives {
  const counts = countByCategory(events);
  const pick = (category: EventCategory) => (counts[category] > 1 ? top(events, category) : null);
  return {
    strongestStorm: pick('storm'),
    largestIceberg: pick('iceberg'),
    largestFire: pick('wildfire'),
  };
}

export const earthSuperlativesOf = (id: string, s: EarthSuperlatives): EarthSuperlative[] =>
  (['strongestStorm', 'largestIceberg', 'largestFire'] as const).filter((k) => s[k]?.id === id);

/** List order: by category, then biggest or strongest first, then newest. */
export function sortEvents(events: readonly EarthEvent[]): EarthEvent[] {
  return [...events].sort(
    (a, b) =>
      CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) ||
      (magnitudeOf(b) ?? -1) - (magnitudeOf(a) ?? -1) ||
      descending(a.updatedAt, b.updatedAt),
  );
}

/** True for a storm whose latest reported wind is hurricane strength. */
export const isHurricaneStrength = (e: EarthEvent): boolean =>
  e.category === 'storm' && e.windKmh !== null && stormClass(e.windKmh).category > 0;

/** "Severe storm", "Volcano", "Iceberg", "Wildfire" or "Planned burn". */
export const kindLabel = (e: EarthEvent): string =>
  e.category === 'wildfire'
    ? e.planned
      ? 'Planned burn'
      : 'Wildfire'
    : CATEGORY_LABEL[e.category].one;

/** Whole days between two moments, at least 1. */
export const daysBetween = (fromIso: string, toMs: number): number =>
  Math.max(1, Math.round((toMs - Date.parse(fromIso)) / MS_PER_DAY));

/**
 * How long ago, in words that stay true across midnight: "about 34 hours ago"
 * under two days (34 hours can be "yesterday" or "two days ago" depending on
 * the clock), then "3 days ago".
 */
export function agoWords(fromIso: string, nowMs: number): string {
  const hours = Math.max(1, Math.round((nowMs - Date.parse(fromIso)) / 3_600_000));
  if (hours < 48) return `about ${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  return `${Math.round(hours / 24)} days ago`;
}
