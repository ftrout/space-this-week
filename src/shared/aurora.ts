// "Aurora chance tonight" for a place, from the Kp index alone.
//
// The model, stated in the page's own words too:
//   - NOAA's rule of thumb: the edge of the aurora zone sits near 66 degrees
//     of magnetic latitude at Kp 0 and moves about 2 degrees towards the
//     equator for each step of Kp;
//   - "good chance" when that edge reaches the place;
//   - "possible" when the edge is within 500 km. NOAA says aurora can be seen
//     from up to 1,000 km away with a perfect view; we use half of that so as
//     not to over-promise;
//   - magnetic latitude comes from the real field (magnetic-grid.ts), not from
//     treating Earth as a tilted bar magnet, which is 3 to 5 degrees out over Europe;
//   - only hours when the Sun is at least 12 degrees below the horizon count.
// It knows nothing about clouds, moonlight or city lights, and says so.
// The reference values and their sources are in compare.ts.
import { AURORA_CITIES, REFERENCE } from './compare.ts';
import { EARTH_RADIUS_KM, KP_WINDOW_MS } from './constants.ts';
import { subsolarLatitudeDeg, toUnitVector, type LatLon } from './geo.ts';
import { MAGNETIC_GRID } from './magnetic-grid.ts';
import { subsolarLongitudeDeg, sunLongitudeDeg } from './sky.ts';
import { formatKp } from './space-weather.ts';
import type { KpReading } from './types.ts';

const DEG = Math.PI / 180;
const KM_PER_DEGREE = (2 * Math.PI * EARTH_RADIUS_KM) / 360;

/** How near the zone's edge must be before we say "possible". */
export const HORIZON_REACH_KM = REFERENCE.auroraSeenFromKm.value / 2;
/** The same reach as degrees of latitude. */
export const HORIZON_REACH_DEG = HORIZON_REACH_KM / KM_PER_DEGREE;
/** How wide the aurora zone is drawn, in degrees of magnetic latitude. */
export const AURORA_BAND_DEG = REFERENCE.auroraBandWidthDeg.value;

const dot = (a: readonly number[], b: readonly number[]): number =>
  a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

let grid: number[][] | null = null;
const gridRows = (): number[][] =>
  (grid ??= MAGNETIC_GRID.rows
    .trim()
    .split('\n')
    .map((row) => row.split(',').map((v) => Number(v) / 10)));

/**
 * Magnetic latitude: the latitude of the magnetic field line through a place,
 * which is what decides where aurora appears. Positive in the magnetic north.
 * Read from a grid worked out from the real field; good to about half a degree
 * away from the magnetic equator and the poles.
 */
export function magneticLatitudeDeg(place: LatLon): number {
  const rows = gridRows();
  const { latStep, lonStep } = MAGNETIC_GRID;
  const columns = 360 / lonStep;
  const y = clamp((90 - place.lat) / latStep, 0, rows.length - 1);
  const x = ((((place.lon + 180) / lonStep) % columns) + columns) % columns;
  const y0 = Math.min(rows.length - 2, Math.floor(y));
  const x0 = Math.floor(x);
  const x1 = (x0 + 1) % columns;
  const fy = y - y0;
  const fx = x - x0;
  const top = rows[y0]![x0]! * (1 - fx) + rows[y0]![x1]! * fx;
  const bottom = rows[y0 + 1]![x0]! * (1 - fx) + rows[y0 + 1]![x1]! * fx;
  return top * (1 - fy) + bottom * fy;
}

/** Magnetic latitude of the aurora zone's equator-side edge at a Kp value. */
export const auroraEdgeDeg = (kp: number): number =>
  REFERENCE.auroraEdgeAtKp0Deg.value - REFERENCE.auroraEdgeStepDeg.value * clamp(kp, 0, 9);

/**
 * A city people know at about the same magnetic latitude as the zone's edge:
 * "about level with Winnipeg", or "between Anchorage and Edmonton".
 */
export function auroraEdgeCity(kp: number): string {
  const edge = auroraEdgeDeg(kp);
  const cities = AURORA_CITIES.cities
    .map((c) => ({ name: c.name, magLat: magneticLatitudeDeg(c) }))
    .sort((a, b) => b.magLat - a.magLat);
  const nearest = cities.reduce((best, c) =>
    Math.abs(c.magLat - edge) < Math.abs(best.magLat - edge) ? c : best,
  );
  if (Math.abs(nearest.magLat - edge) <= 1) return `about level with ${nearest.name}`;
  const south = cities.find((c) => c.magLat < edge);
  const north = cities.findLast((c) => c.magLat > edge);
  if (north && south) return `between ${north.name} and ${south.name}`;
  return north ? `south of ${north.name}` : `north of ${south!.name}`;
}

/**
 * The line of equal magnetic latitude around one magnetic pole, as points on
 * the map: one per `stepDeg` of longitude, west to east from 180° W. Used to
 * draw the aurora zone. `magLatDeg` is positive; `south` picks the hemisphere.
 */
export function magneticLatitudeLine(magLatDeg: number, south: boolean, stepDeg = 3): LatLon[] {
  const sign = south ? -1 : 1;
  const target = Math.abs(magLatDeg);
  const out: LatLon[] = [];
  for (let lon = -180; lon < 180; lon += stepDeg) {
    // Walk from the equator towards the pole until the line is crossed.
    let previous = sign * magneticLatitudeDeg({ lat: 0, lon });
    let lat = 90;
    for (let step = 1; step <= 90; step++) {
      const here = sign * magneticLatitudeDeg({ lat: sign * step, lon });
      if (here >= target) {
        lat = step - 1 + (here > previous ? (target - previous) / (here - previous) : 0);
        break;
      }
      previous = here;
    }
    out.push({ lat: sign * Math.min(90, Math.max(0, lat)), lon });
  }
  return out;
}

/** The point on Earth where the Sun is overhead at a moment. */
export const subsolarPoint = (ms: number): LatLon => ({
  lat: subsolarLatitudeDeg(sunLongitudeDeg(ms)),
  lon: subsolarLongitudeDeg(ms),
});

/** Height of the Sun above the horizon at a place, degrees. Good to a degree or two. */
export function sunAltitudeDeg(place: LatLon, ms: number): number {
  const s = dot(toUnitVector(place), toUnitVector(subsolarPoint(ms)));
  return Math.asin(clamp(s, -1, 1)) / DEG;
}

export const isDark = (place: LatLon, ms: number): boolean =>
  sunAltitudeDeg(place, ms) < REFERENCE.darkSunAltitudeDeg.value;

export interface Night {
  startMs: number;
  endMs: number;
}

const STEP_MS = 10 * 60_000;
const DAY_MS = 24 * 3_600_000;

/**
 * The dark hours that are under way or come next: from now (if it is already
 * dark) or from dusk, to dawn. Null when it does not get dark in the next
 * 24 hours (high latitudes in summer). Never longer than 24 hours.
 */
export function nextNight(place: LatLon, nowMs: number): Night | null {
  let start: number | null = null;
  for (let t = nowMs; t <= nowMs + DAY_MS; t += STEP_MS) {
    if (isDark(place, t)) {
      start = t;
      break;
    }
  }
  if (start === null) return null;
  let end = start + STEP_MS;
  while (end < start + DAY_MS && isDark(place, end)) end += STEP_MS;
  return { startMs: start, endMs: end };
}

export type AuroraLevel = 'good' | 'possible' | 'unlikely' | 'no-dark' | 'no-forecast';

/** The chance at a magnetic latitude when Kp is at a given value. */
export function auroraLevelAt(magLatDeg: number, kp: number): 'good' | 'possible' | 'unlikely' {
  const gapKm = (auroraEdgeDeg(kp) - Math.abs(magLatDeg)) * KM_PER_DEGREE;
  return gapKm <= 0 ? 'good' : gapKm <= HORIZON_REACH_KM ? 'possible' : 'unlikely';
}

/** The lowest whole Kp at which a magnetic latitude reaches a level. Above 9 means never. */
export function kpNeeded(magLatDeg: number, level: 'good' | 'possible'): number {
  const reachDeg = level === 'possible' ? HORIZON_REACH_KM / KM_PER_DEGREE : 0;
  const kp =
    (REFERENCE.auroraEdgeAtKp0Deg.value - Math.abs(magLatDeg) - reachDeg) /
    REFERENCE.auroraEdgeStepDeg.value;
  return Math.max(0, Math.ceil(kp - 1e-9));
}

export interface AuroraOutlook {
  level: AuroraLevel;
  /** Magnetic latitude of the place, degrees; negative in the south. */
  magLatDeg: number;
  /** Which way to look: towards the nearer magnetic pole. */
  look: 'north' | 'south';
  /** Tonight's dark hours, or null if there are none. */
  night: Night | null;
  /** The reading with the highest Kp during those hours. */
  peak: KpReading | null;
  /** How far the zone's edge is from the place at that Kp, km. Zero when it reaches. */
  edgeGapKm: number | null;
  /** Lowest whole Kp for "possible" and for "good" here. Above 9 means never. */
  kpForPossible: number;
  kpForGood: number;
}

/** Tonight's outlook for a place, from the Kp readings (measured and forecast). */
export function auroraOutlook(
  place: LatLon,
  readings: readonly KpReading[],
  nowMs: number,
): AuroraOutlook {
  const magLatDeg = magneticLatitudeDeg(place);
  const night = nextNight(place, nowMs);
  const base = {
    magLatDeg,
    look: magLatDeg >= 0 ? ('north' as const) : ('south' as const),
    night,
    kpForPossible: kpNeeded(magLatDeg, 'possible'),
    kpForGood: kpNeeded(magLatDeg, 'good'),
  };
  if (!night) return { ...base, level: 'no-dark', peak: null, edgeGapKm: null };

  let peak: KpReading | null = null;
  for (const r of readings) {
    const start = Date.parse(r.at);
    const overlaps = start < night.endMs && start + KP_WINDOW_MS > night.startMs;
    if (overlaps && (!peak || r.kp > peak.kp)) peak = r;
  }
  if (!peak) return { ...base, level: 'no-forecast', peak: null, edgeGapKm: null };
  const gapKm = Math.max(0, (auroraEdgeDeg(peak.kp) - Math.abs(magLatDeg)) * KM_PER_DEGREE);
  return { ...base, level: auroraLevelAt(magLatDeg, peak.kp), peak, edgeGapKm: gapKm };
}

export const AURORA_ANSWER: Record<AuroraLevel, string> = {
  good: 'Good chance',
  possible: 'Possible, low on the horizon',
  unlikely: 'Unlikely',
  'no-dark': 'Not dark enough',
  'no-forecast': 'No forecast yet',
};

/** What the outlook rests on and what it leaves out. Shown under every answer. */
export const AURORA_CAVEAT =
  'This is a rule of thumb from one number, the Kp index. It does not know about clouds, moonlight or city lights.';

export interface AuroraFormat {
  /** "about 450 km" in the visitor's units. */
  distance(km: number): string;
  /** "9 PM to midnight" for the 3-hour window that starts at a moment. */
  window(startMs: number): string;
}

/** One or two sentences that explain the answer for a place. */
export function auroraReason(o: AuroraOutlook, placeName: string, fmt: AuroraFormat): string {
  if (o.level === 'no-dark') {
    return `At this time of year the sky over ${placeName} does not get dark enough: the Sun stays less than 12\u00b0 below the horizon all night, and aurora needs a dark sky.`;
  }
  if (o.level === 'no-forecast' || !o.peak) {
    return 'NOAA\u2019s forecast does not reach tonight\u2019s dark hours yet. Check back in an hour or two.';
  }
  const kp = formatKp(o.peak.kp);
  const peak = `The highest Kp expected in tonight\u2019s dark hours is ${kp}, from ${fmt.window(Date.parse(o.peak.at))}.`;
  if (o.level === 'good') {
    return `${peak} At that level the aurora zone reaches as far as ${placeName}.`;
  }
  if (o.level === 'possible') {
    return `${peak} That puts the edge of the aurora zone ${fmt.distance(o.edgeGapKm ?? 0)} to the ${o.look} of ${placeName}: near enough to show low on the ${o.look}ern horizon from a dark place with a clear view.`;
  }
  if (o.kpForPossible > 9) {
    return `${peak} ${placeName} is a long way from the magnetic poles: even the strongest storms on the scale, Kp 9, rarely bring aurora this far.`;
  }
  return `${peak} From ${placeName} you would need about Kp ${o.kpForPossible} or more.`;
}
