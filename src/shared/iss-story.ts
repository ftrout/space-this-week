// The space station page in words: where it is, how to picture its numbers,
// and whether it can be seen from a place. Pure: anything that depends on
// the visitor (units, time zone) is passed in.
import { heightAsJourney, tripAtSpeed, viewFromOrbit } from './compare.ts';
import { distanceKm, type LatLon } from './geo.ts';
import { ISS_NAME } from './iss.ts';
import {
  bearingDeg,
  compassWord,
  highestPossibleElevationDeg,
  PASS_MIN_ELEVATION_DEG,
  PASS_WINDOW_HOURS,
  type OrbitPoint,
  type Pass,
  type PassWindow,
} from './orbit.ts';
import { allPlaces, type Place } from './places.ts';

export interface IssFormat {
  /** A distance on Earth in the visitor's units: "414 km". */
  km(km: number): string;
  /** A speed in the visitor's units: "27,600 km/h". */
  speed(kms: number): string;
  /** A clock time: "6:01 AM", with the place's name when it is not the device's zone. */
  clock(ms: number): string;
  /** A day and a time: "today at 6:01 AM", "Sunday at 6:01 AM". */
  when(ms: number): string;
}

/** Closer than this to a listed city, the station is simply "over" it. */
const OVER_KM = 150;

export interface NearestPlace {
  place: Place;
  km: number;
  /** Compass bearing from the city to the point, degrees. */
  bearingDeg: number;
}

/**
 * The listed city nearest a point on the ground. Research stations in
 * Antarctica are left out: "north of Troll" helps nobody find the place.
 */
export function nearestPlace(point: LatLon): NearestPlace {
  let best: Place | null = null;
  let bestKm = Infinity;
  for (const place of allPlaces()) {
    if (place.zone?.startsWith('Antarctica/')) continue;
    const km = distanceKm(point, place);
    if (km < bestKm) {
      bestKm = km;
      best = place;
    }
  }
  return { place: best!, km: bestKm, bearingDeg: bearingDeg(best!, point) };
}

/** "over Honolulu", or "1,240 km south-west of Honolulu". */
export function whereWords(point: LatLon, fmt: IssFormat): string {
  const { place, km, bearingDeg: bearing } = nearestPlace(point);
  return km < OVER_KM
    ? `over ${place.name}`
    : `${fmt.km(km)} ${compassWord(bearing)} of ${place.name}`;
}

/** The sentence at the top of the page, for one moment. */
export function issHeadline(point: OrbitPoint, fmt: IssFormat): string {
  return `The ${ISS_NAME} is ${fmt.km(point.altKm)} above the Earth right now, ${whereWords(point, fmt)}, moving at ${fmt.speed(point.speedKms)}.`;
}

/** The same for the hidden description of the 3D view. */
export function sceneDescription(point: OrbitPoint, placeName: string, fmt: IssFormat): string {
  return (
    `A globe of the Earth, from NASA\u2019s Blue Marble pictures, with day and night as they are at the time on the timeline and the Milky Way where it really is behind it. ` +
    `The space station is ${whereWords(point, fmt)}, ${fmt.km(point.altKm)} up, ${point.sunlit ? 'in sunlight' : 'in Earth\u2019s shadow'}. ` +
    `A bright line shows its path for the next lap and a faint line the lap before; a ring marks how much of the Earth the crew can see, and a marker shows ${placeName}. ` +
    `The same numbers are in the panel, and the times it can be seen from ${placeName} are listed there.`
  );
}

export const speedComparison = (kms: number): string => tripAtSpeed(kms).text;
export const heightComparison = (altKm: number): string => heightAsJourney(altKm);

/** "about 2,240 km in every direction: about 3% of the Earth at once" */
export function viewWords(altKm: number, fmt: IssFormat): string {
  const view = viewFromOrbit(altKm);
  return `about ${fmt.km(view.reachKm)} in every direction: about ${view.percent}% of the Earth at once`;
}

// --- When can I see it? ---------------------------------------------------------

/** How high a pass climbs, in words a person can use outdoors. */
export function elevationWords(deg: number): string {
  if (deg >= 80) return 'almost straight overhead';
  if (deg >= 60) return 'high overhead';
  if (deg >= 40) return 'about halfway up the sky';
  if (deg >= 20) return 'about a third of the way up the sky';
  return 'low in the sky';
}

const minutes = (ms: number): string => {
  const n = Math.max(1, Math.round(ms / 60_000));
  return `${n} ${n === 1 ? 'minute' : 'minutes'}`;
};

/** "Look south-west. It climbs ... and crosses to the north-east in about 6 minutes." */
export function passDirections(w: PassWindow): string {
  const from = compassWord(w.startAzimuthDeg);
  const to = compassWord(w.endAzimuthDeg);
  const start = w.appearsFromShadow
    ? `It comes out of Earth\u2019s shadow in the ${from}, already part-way up the sky`
    : `Look ${from}`;
  const climb = `It climbs ${elevationWords(w.peakElevationDeg)} (${Math.round(w.peakElevationDeg)}\u00b0)`;
  const length = minutes(w.endMs - w.startMs);
  const end = w.fadesIntoShadow
    ? `fades into Earth\u2019s shadow in the ${to} after about ${length}`
    : from === to
      ? `is gone again after about ${length}`
      : `crosses to the ${to} in about ${length}`;
  return `${start}. ${climb} and ${end}.`;
}

/** One line for a list: "Up to 82\u00b0 \u00b7 south-west to north-east \u00b7 fades into Earth\u2019s shadow". */
export function passSummary(w: PassWindow): string {
  const from = compassWord(w.startAzimuthDeg);
  const to = compassWord(w.endAzimuthDeg);
  return [
    `Up to ${Math.round(w.peakElevationDeg)}\u00b0`,
    from === to ? `in the ${from}` : `${from} to ${to}`,
    w.appearsFromShadow && 'comes out of Earth\u2019s shadow',
    w.fadesIntoShadow && 'fades into Earth\u2019s shadow',
  ]
    .filter(Boolean)
    .join(' \u00b7 ');
}

export type SightingLevel = 'soon' | 'none' | 'never';

export interface Sightings {
  level: SightingLevel;
  /** The short answer: "Sunday at 6:01 AM", "Not in the next 3 days". */
  title: string;
  reason: string;
  /** Passes that can be seen, oldest first. */
  visible: Pass[];
  /** Passes overhead that cannot be seen, by why. */
  daylight: number;
  shadow: number;
}

const DAYS = PASS_WINDOW_HOURS / 24;

export interface SightingInput {
  passes: Pass[];
  placeName: string;
  latitudeDeg: number;
  inclinationDeg: number;
  altKm: number;
}

/** The answer to "when can I see it from here?", with its reasons. */
export function sightings(input: SightingInput, fmt: IssFormat): Sightings {
  const { passes, placeName } = input;
  const visible = passes.filter((p) => p.visible);
  const daylight = passes.filter((p) => p.hidden === 'daylight').length;
  const shadow = passes.filter((p) => p.hidden === 'shadow').length;
  const base = { visible, daylight, shadow };

  const next = visible[0]?.visible;
  if (next) {
    return {
      ...base,
      level: 'soon',
      title: capitalize(fmt.when(next.startMs)),
      reason: `${passDirections(next)} It looks like a very bright star moving steadily across the sky, with no flashing lights.`,
    };
  }

  const ceiling = Math.max(
    highestPossibleElevationDeg(input.latitudeDeg, input.inclinationDeg, input.altKm),
    ...passes.map((p) => p.peakElevationDeg),
  );
  if (ceiling < PASS_MIN_ELEVATION_DEG + 5) {
    const side = input.latitudeDeg >= 0 ? 'north' : 'south';
    return {
      ...base,
      level: 'never',
      title: `Too far ${side} to see it well`,
      reason:
        `From ${placeName} the station never climbs more than about ${Math.max(0, Math.round(ceiling))}\u00b0 above the horizon. ` +
        `Its orbit reaches only as far ${side} as latitude ${input.inclinationDeg.toFixed(1)}\u00b0, so it stays low in the ${side === 'north' ? 'south' : 'north'}ern sky here, if it rises at all.`,
    };
  }

  const count = passes.length;
  const hiddenWords =
    daylight && shadow
      ? `${daylight} in daylight and ${shadow} while it is in Earth\u2019s shadow`
      : daylight
        ? 'always in daylight'
        : 'always while it is in Earth\u2019s shadow';
  return {
    ...base,
    level: 'none',
    title: `Not in the next ${DAYS} days`,
    reason:
      count === 0
        ? `The station does not pass high over ${placeName} in the next ${DAYS} days.`
        : `The station passes over ${placeName} ${count === 1 ? 'once' : `${count} times`} in the next ${DAYS} days, but ${count === 1 ? (daylight ? 'in daylight' : 'while it is in Earth\u2019s shadow') : hiddenWords}, when it cannot be seen. That changes from week to week.`,
  };
}

/** "It also passes over 13 more times ... when it cannot be seen." Empty when there are none. */
export function hiddenPassNote(s: Sightings): string {
  const hidden = s.daylight + s.shadow;
  if (s.level !== 'soon' || hidden === 0) return '';
  const why =
    s.daylight && s.shadow
      ? 'in daylight or while it is in Earth\u2019s shadow'
      : s.daylight
        ? 'in daylight'
        : 'while it is in Earth\u2019s shadow';
  return `It also passes over ${hidden === 1 ? 'once more' : `${hidden} more times`} in these ${DAYS} days, ${why}, when it cannot be seen.`;
}

export const SIGHTING_CAVEAT = `An estimate from the station\u2019s latest orbit: times can be off by a minute, more after the station fires its engines, and clouds are not counted. We list passes that climb at least ${PASS_MIN_ELEVATION_DEG}\u00b0 above the horizon while the Sun is at least 6\u00b0 below it.`;

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
