// Words for the Earth page that both the Worker (headline) and the site use.
import type { EarthEvent, EarthEventsData, EventCategory } from './types.ts';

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

/** The name people would use: "Tropical Cyclone Bertrand", "Planned burn near \u2026". */
export function eventTitle(e: EarthEvent): string {
  if (e.category === 'wildfire') {
    if (e.planned) return e.place ? `Planned burn near ${e.place}` : 'Planned burn';
    return e.place ? `${e.name} fire, ${e.place}` : `${e.name} fire`;
  }
  return e.title;
}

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
  return `NASA is tracking ${count(n, 'natural event', 'natural events')} on Earth right now: ${list(parts)}.`;
}
