// Where the space station is, was and will be, worked out from its orbit's
// elements with the standard SGP4 model (the satellite.js package), and when
// it can be seen from a place on the ground. Pure functions of the elements
// and the clock: nothing here touches the network or the page.
//
// satellite.js is reached through ./sgp4.ts only. The Worker does not use it.
import {
  degreesLat,
  degreesLong,
  ecfToLookAngles,
  eciToEcf,
  eciToGeodetic,
  gstime,
  jday,
  json2satrec,
  propagate,
  shadowFraction,
  sunPos,
} from './sgp4.ts';
import { REFERENCE } from './compare.ts';
import { EARTH_RADIUS_KM } from './constants.ts';
import type { LatLon } from './geo.ts';
import type { IssElements } from './types.ts';

const DEG = Math.PI / 180;

/** The station at one moment. */
export interface OrbitPoint extends LatLon {
  ms: number;
  /** Height above the ground, km. */
  altKm: number;
  /** Speed along its orbit, km/s. */
  speedKms: number;
  /** False while it is in Earth's shadow. */
  sunlit: boolean;
}

/** The station as seen from a place on the ground. */
export interface Look {
  /** Height above the horizon, degrees. Negative when it is below it. */
  elevationDeg: number;
  /** Compass bearing, degrees clockwise from north. */
  azimuthDeg: number;
  /** Straight-line distance, km. */
  rangeKm: number;
}

export interface Orbit {
  /** Null if the model cannot place it (elements far out of date). */
  at(ms: number): OrbitPoint | null;
  look(place: LatLon, ms: number): Look | null;
}

/** The Sun's direction from Earth's centre, in the frame the orbit model uses. */
const sunAt = (date: Date) => sunPos(jday(date)).rsun;

export function createOrbit(elements: IssElements): Orbit {
  const satrec = json2satrec(elements);
  return {
    at(ms) {
      const date = new Date(ms);
      const state = propagate(satrec, date);
      if (!state) return null;
      const { position, velocity } = state;
      const ground = eciToGeodetic(position, gstime(date));
      return {
        ms,
        lat: degreesLat(ground.latitude),
        lon: degreesLong(ground.longitude),
        altKm: ground.height,
        speedKms: Math.hypot(velocity.x, velocity.y, velocity.z),
        sunlit: shadowFraction(sunAt(date), position) < 0.5,
      };
    },
    look(place, ms) {
      const date = new Date(ms);
      const state = propagate(satrec, date);
      if (!state) return null;
      const angles = ecfToLookAngles(
        { latitude: place.lat * DEG, longitude: place.lon * DEG, height: 0 },
        eciToEcf(state.position, gstime(date)),
      );
      return {
        elevationDeg: angles.elevation / DEG,
        azimuthDeg: (((angles.azimuth / DEG) % 360) + 360) % 360,
        rangeKm: angles.rangeSat,
      };
    },
  };
}

/** The station's positions from one moment to another, oldest first. */
export function groundTrack(
  orbit: Orbit,
  fromMs: number,
  toMs: number,
  stepMs = 30_000,
): OrbitPoint[] {
  const out: OrbitPoint[] = [];
  for (let t = fromMs; t < toMs; t += stepMs) {
    const p = orbit.at(t);
    if (p) out.push(p);
  }
  const last = orbit.at(toMs);
  if (last) out.push(last);
  return out;
}

/** The point on Earth where the Sun is overhead at a moment. */
export function subsolarPoint(ms: number): LatLon {
  const date = new Date(ms);
  const sun = sunAt(date);
  const lon = (Math.atan2(sun.y, sun.x) - gstime(date)) / DEG;
  return {
    lat: Math.asin(sun.z / Math.hypot(sun.x, sun.y, sun.z)) / DEG,
    lon: (((lon % 360) + 540) % 360) - 180,
  };
}

/**
 * Height of the Sun above the horizon at a place, degrees. Uses the orbit
 * library's Sun, good to a small fraction of a degree: the edge of twilight
 * decides whether a pass is listed.
 */
export function sunAltitudeDeg(place: LatLon, ms: number): number {
  const date = new Date(ms);
  const sun = sunAt(date);
  const length = Math.hypot(sun.x, sun.y, sun.z);
  // "Straight up" at the place, in the same frame as the Sun.
  const turn = gstime(date) + place.lon * DEG;
  const cosLat = Math.cos(place.lat * DEG);
  const up = {
    x: cosLat * Math.cos(turn),
    y: cosLat * Math.sin(turn),
    z: Math.sin(place.lat * DEG),
  };
  const s = (up.x * sun.x + up.y * sun.y + up.z * sun.z) / length;
  return Math.asin(Math.min(1, Math.max(-1, s))) / DEG;
}

// --- When it can be seen ----------------------------------------------------------------

/** Why a pass overhead cannot be seen, when it cannot. */
export type PassHidden = 'daylight' | 'shadow';

/** One time the station climbs well above the horizon at a place. */
export interface Pass {
  /** Above the minimum height from ... to ... */
  riseMs: number;
  setMs: number;
  /** Highest point of the whole pass. */
  peakMs: number;
  peakElevationDeg: number;
  /**
   * The stretch during which it can be seen: high enough, lit by the Sun,
   * against a dark enough sky. Null when there is no such stretch.
   */
  visible: PassWindow | null;
  /** Set when `visible` is null. */
  hidden: PassHidden | null;
}

export interface PassWindow {
  startMs: number;
  endMs: number;
  /** Highest it gets while visible. */
  peakMs: number;
  peakElevationDeg: number;
  startAzimuthDeg: number;
  endAzimuthDeg: number;
  startElevationDeg: number;
  endElevationDeg: number;
  /** It comes out of Earth's shadow part-way up, instead of rising into view. */
  appearsFromShadow: boolean;
  /** It fades into Earth's shadow part-way down, instead of setting. */
  fadesIntoShadow: boolean;
}

/**
 * Passes that never get this high are left out: close to the horizon there
 * are usually trees, roofs and haze in the way. Our choice, stated on the page.
 */
export const PASS_MIN_ELEVATION_DEG = 10;
/** The sky is dark enough once the Sun is this far below the horizon (end of civil twilight). */
export const PASS_SUN_BELOW_DEG = REFERENCE.civilTwilightSunAltitudeDeg.value;
/** A sighting shorter than this is not listed. */
export const PASS_MIN_VISIBLE_MS = 60_000;
/** How far ahead passes are worked out. */
export const PASS_WINDOW_HOURS = 72;

const COARSE_MS = 30_000;
const FINE_MS = 5_000;

/**
 * Every pass above the minimum height in the hours after `fromMs`, oldest
 * first, each with the stretch (if any) during which it can be seen.
 */
export function findPasses(
  orbit: Orbit,
  place: LatLon,
  fromMs: number,
  hours = PASS_WINDOW_HOURS,
): Pass[] {
  const untilMs = fromMs + hours * 3_600_000;
  const passes: Pass[] = [];
  const elevation = (ms: number): number => orbit.look(place, ms)?.elevationDeg ?? -90;

  let t = fromMs;
  while (t <= untilMs) {
    const e = elevation(t);
    if (e < 0) {
      // Far below the horizon it cannot come up within the next few minutes.
      t += e < -25 ? 4 * COARSE_MS : COARSE_MS;
      continue;
    }
    // Above the horizon: walk back to where this pass began, then through it.
    let begin = t;
    while (begin > fromMs && elevation(begin - FINE_MS) >= 0) begin -= FINE_MS;
    let end = t;
    while (elevation(end + FINE_MS) >= 0) end += FINE_MS;
    const pass = describePass(orbit, place, begin, end);
    if (pass) passes.push(pass);
    t = end + COARSE_MS;
  }
  return passes;
}

function describePass(orbit: Orbit, place: LatLon, beginMs: number, endMs: number): Pass | null {
  interface Sample {
    ms: number;
    look: Look;
    seen: boolean;
    lit: boolean;
    dark: boolean;
  }
  const samples: Sample[] = [];
  for (let ms = beginMs; ms <= endMs; ms += FINE_MS) {
    const look = orbit.look(place, ms);
    const point = orbit.at(ms);
    if (!look || !point || look.elevationDeg < PASS_MIN_ELEVATION_DEG) continue;
    const dark = sunAltitudeDeg(place, ms) <= PASS_SUN_BELOW_DEG;
    samples.push({ ms, look, lit: point.sunlit, dark, seen: point.sunlit && dark });
  }
  if (samples.length === 0) return null;
  const highest = (list: Sample[]): Sample =>
    list.reduce((best, s) => (s.look.elevationDeg > best.look.elevationDeg ? s : best));
  const peak = highest(samples);

  // The longest unbroken run of samples in which it can be seen.
  let best: Sample[] = [];
  let run: Sample[] = [];
  for (const s of samples) {
    if (s.seen) run.push(s);
    else run = [];
    if (run.length > best.length) best = run;
  }
  let visible: PassWindow | null = null;
  if (best.length > 0 && best.at(-1)!.ms - best[0]!.ms >= PASS_MIN_VISIBLE_MS) {
    const first = best[0]!;
    const last = best.at(-1)!;
    const top = highest(best);
    const before = samples[samples.indexOf(first) - 1];
    const after = samples[samples.indexOf(last) + 1];
    visible = {
      startMs: first.ms,
      endMs: last.ms,
      peakMs: top.ms,
      peakElevationDeg: top.look.elevationDeg,
      startAzimuthDeg: first.look.azimuthDeg,
      endAzimuthDeg: last.look.azimuthDeg,
      startElevationDeg: first.look.elevationDeg,
      endElevationDeg: last.look.elevationDeg,
      appearsFromShadow: !!before && !before.lit,
      fadesIntoShadow: !!after && !after.lit,
    };
  }
  return {
    riseMs: samples[0]!.ms,
    setMs: samples.at(-1)!.ms,
    peakMs: peak.ms,
    peakElevationDeg: peak.look.elevationDeg,
    visible,
    // Daylight wins when both are true: it is what the visitor would notice.
    hidden: visible ? null : samples.some((s) => !s.dark) ? 'daylight' : 'shadow',
  };
}

/**
 * When the station next passes between sunlight and Earth's shadow, looking
 * up to two hours ahead. Null when it stays as it is for that long (for a few
 * days at a time its orbit keeps it in sunlight all the way round).
 */
export function nextLightChange(orbit: Orbit, fromMs: number): number | null {
  const start = orbit.at(fromMs);
  if (!start) return null;
  const STEP = 20_000;
  for (let t = fromMs + STEP; t <= fromMs + 2 * 3_600_000; t += STEP) {
    const p = orbit.at(t);
    if (!p) return null;
    if (p.sunlit !== start.sunlit) {
      // Narrow it down to the second.
      let lo = t - STEP;
      let hi = t;
      while (hi - lo > 1000) {
        const mid = (lo + hi) / 2;
        if (orbit.at(mid)?.sunlit === start.sunlit) lo = mid;
        else hi = mid;
      }
      return Math.round(hi / 1000) * 1000;
    }
  }
  return null;
}

/** The highest the station can ever climb above the horizon at a latitude, degrees. */
export function highestPossibleElevationDeg(
  latitudeDeg: number,
  inclinationDeg: number,
  altKm: number,
): number {
  // Angle at Earth's centre between the place and the nearest the track comes.
  const gap = Math.max(0, Math.abs(latitudeDeg) - inclinationDeg) * DEG;
  if (gap === 0) return 90;
  const r = EARTH_RADIUS_KM + altKm;
  return Math.atan2(r * Math.cos(gap) - EARTH_RADIUS_KM, r * Math.sin(gap)) / DEG;
}

const COMPASS = [
  'north',
  'north-east',
  'east',
  'south-east',
  'south',
  'south-west',
  'west',
  'north-west',
] as const;

/** "north-west" for a bearing of 315 degrees. */
export const compassWord = (azimuthDeg: number): string =>
  COMPASS[Math.round((((azimuthDeg % 360) + 360) % 360) / 45) % 8]!;

/** Compass bearing from one place to another along the great circle, degrees. */
export function bearingDeg(from: LatLon, to: LatLon): number {
  const dLon = (to.lon - from.lon) * DEG;
  const y = Math.sin(dLon) * Math.cos(to.lat * DEG);
  const x =
    Math.cos(from.lat * DEG) * Math.sin(to.lat * DEG) -
    Math.sin(from.lat * DEG) * Math.cos(to.lat * DEG) * Math.cos(dLon);
  return (((Math.atan2(y, x) / DEG) % 360) + 360) % 360;
}
