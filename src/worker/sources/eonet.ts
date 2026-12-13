// NASA EONET v3 (open natural events) -> EarthEvent[].
// Fields we depend on are documented in test/fixtures/FIELDS.md.
import { z } from 'zod';
import { KM2_PER_ACRE, KM_PER_NAUTICAL_MILE } from '../../shared/constants.ts';
import { pathLengthKm } from '../../shared/geo.ts';
import {
  EarthEventsDataSchema,
  type EarthEvent,
  type EarthEventsData,
  type EventCategory,
  type Source,
  type TrackPoint,
} from '../../shared/types.ts';
import { MAX_BAD_ROW_SHARE, UpstreamShapeError } from './errors.ts';
import { ascending, descending } from '../../shared/order.ts';

export const EONET_SOURCE: Source = {
  name: 'EONET, the Earth Observatory Natural Event Tracker',
  url: 'https://eonet.gsfc.nasa.gov/',
  credit: 'NASA Earth Observatory',
};

/** EONET category id -> ours. Categories not listed here are not shown. */
const CATEGORY: Record<string, EventCategory> = {
  severeStorms: 'storm',
  volcanoes: 'volcano',
  seaLakeIce: 'iceberg',
  wildfires: 'wildfire',
};

/** EONET source id -> the organisation's name, for "Reported by". */
const REPORTER: Record<string, string> = {
  IRWIN: 'IRWIN, the US interagency wildfire reporting system',
  JTWC: 'Joint Typhoon Warning Center',
  NOAA_NHC: 'US National Hurricane Center',
  SIVolcano: 'Smithsonian Global Volcanism Program',
  NATICE: 'US National Ice Center',
  EO: 'NASA Earth Observatory',
};

const ResponseSchema = z.object({
  title: z.string().includes('EONET'),
  events: z.array(z.unknown()),
});

const PointSchema = z.object({
  type: z.literal('Point'),
  date: z.iso.datetime(),
  coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
  magnitudeValue: z.number().nonnegative().nullable().optional(),
  magnitudeUnit: z.string().nullable().optional(),
});
type Point = z.infer<typeof PointSchema>;

const EventSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1),
  closed: z.string().nullable().optional(),
  categories: z.array(z.object({ id: z.string() })).min(1),
  sources: z.array(z.object({ id: z.string().min(1), url: z.url() })).min(1),
  geometry: z.array(z.unknown()).min(1),
});

/** How many recent positions to keep per moving event. */
const TRACK_POINTS: Record<EventCategory, number> = {
  storm: 120,
  iceberg: 8,
  volcano: 0,
  wildfire: 0,
};

const round = (n: number, digits = 0): number => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

/** A reported magnitude in the unit we store, or null if the unit is not one we know. */
function magnitude(point: Point, category: EventCategory): number | null {
  const value = point.magnitudeValue;
  if (value == null) return null;
  const unit = point.magnitudeUnit;
  if (category === 'storm' && unit === 'kts') return round(value * KM_PER_NAUTICAL_MILE);
  if (unit === 'acres') return round(value * KM2_PER_ACRE, 2);
  if (unit === 'NM^2') return round(value * KM_PER_NAUTICAL_MILE ** 2);
  return null;
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
};
/** EONET titles arrive HTML-escaped ("119-1 &amp; 84-2"). We store plain text. */
export const plainText = (s: string): string =>
  s
    .replace(/&(?:amp|lt|gt|quot|apos|#39);/g, (m) => ENTITIES[m]!)
    .replace(/\s+/g, ' ')
    .trim();

/** "Prescribed Fire X, County, State" -> name, place and whether it was planned. */
export function parseTitle(
  title: string,
  category: EventCategory,
): Pick<EarthEvent, 'name' | 'place' | 'planned'> {
  const t = title.trim();
  if (category === 'wildfire') {
    const planned = /^prescribed\b|\bRX\b/i.test(t);
    const m = /^(?:Prescribed Fire|Wildfire)\s+(.+?),\s*([^,]+),\s*([^,]+)$/i.exec(t);
    return m
      ? { name: m[1]!.trim(), place: `${m[2]!.trim()}, ${m[3]!.trim()}`, planned }
      : { name: t, place: null, planned };
  }
  if (category === 'volcano') {
    const m = /^(.+?)\s+Volcano,\s*(.+)$/i.exec(t);
    return { name: m?.[1] ?? t, place: m?.[2]?.trim() ?? null, planned: false };
  }
  if (category === 'storm') {
    const m =
      /^(?:Super Typhoon|Typhoon|Hurricane|Tropical Cyclone|Tropical Storm|Tropical Depression|Cyclone)\s+(.+)$/i.exec(
        t,
      );
    return { name: m?.[1] ?? t, place: null, planned: false };
  }
  const m = /^Iceberg\s+(.+)$/i.exec(t);
  return { name: m?.[1] ?? t, place: null, planned: false };
}

function toEvent(raw: unknown): EarthEvent | 'skip' | 'bad' {
  const parsed = EventSchema.safeParse(raw);
  if (!parsed.success) return 'bad';
  const e = parsed.data;
  // We ask for open events; anything closed or in a category we do not show is skipped.
  if (e.closed) return 'skip';
  const category = CATEGORY[e.categories[0]!.id];
  if (!category) return 'skip';

  const points = e.geometry
    .map((g) => PointSchema.safeParse(g))
    .flatMap((r) => (r.success ? [r.data] : []))
    .sort((a, b) => ascending(a.date, b.date));
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return 'bad';

  const track: TrackPoint[] = points.map((p) => ({
    at: new Date(p.date).toISOString(),
    lon: p.coordinates[0],
    lat: p.coordinates[1],
    value: magnitude(p, category),
  }));
  const latest = track.at(-1)!.value;
  const moves = TRACK_POINTS[category] > 0 && track.length > 1;
  const source = e.sources[0]!;
  const title = plainText(e.title);
  return {
    id: e.id,
    category,
    title,
    ...parseTitle(title, category),
    startedAt: new Date(first.date).toISOString(),
    updatedAt: new Date(last.date).toISOString(),
    lon: last.coordinates[0],
    lat: last.coordinates[1],
    areaKm2: category === 'storm' ? null : latest || null,
    windKmh: category === 'storm' ? latest : null,
    peakWindKmh:
      category === 'storm' && latest !== null ? Math.max(...track.map((p) => p.value ?? 0)) : null,
    travelledKm: moves ? round(pathLengthKm(track)) : null,
    track: moves ? track.slice(-TRACK_POINTS[category]) : [],
    reportedBy: { name: REPORTER[source.id] ?? source.id, url: source.url },
  };
}

/**
 * Validates the response and returns the open events we show. Throws
 * `UpstreamShapeError` on a wrong shape, too many unreadable events, or an
 * empty result (there are always icebergs), so the last good data stays in KV.
 */
export function normalizeEonet(
  raw: unknown,
  window: { windowStart: string; windowEnd: string },
): EarthEventsData {
  const parsed = ResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new UpstreamShapeError(
      `EONET: unexpected response shape: ${parsed.error.issues[0]?.message}`,
    );
  }
  const events: EarthEvent[] = [];
  let bad = 0;
  for (const row of parsed.data.events) {
    const event = toEvent(row);
    if (event === 'bad') bad++;
    else if (event !== 'skip') events.push(event);
  }
  const total = parsed.data.events.length;
  if (total > 0 && bad / total > MAX_BAD_ROW_SHARE) {
    throw new UpstreamShapeError(`EONET: ${bad} of ${total} events were unreadable`);
  }
  if (events.length === 0) {
    throw new UpstreamShapeError('EONET: no events we can show, refusing to replace good data');
  }
  events.sort((a, b) => descending(a.updatedAt, b.updatedAt) || ascending(a.id, b.id));
  return EarthEventsDataSchema.parse({ ...window, events });
}
