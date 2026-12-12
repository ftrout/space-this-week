// Where an eruption's leading edge is at a moment, for the "Sun to Earth"
// view. A deliberate simplification, and the page says so: a steady pace.
//   - NASA measures each eruption's speed and direction as it crosses
//     21.5 solar radii (a tenth of the way to Earth) and records when.
//   - Where NASA's model gives an arrival time at Earth, the edge is drawn
//     reaching Earth's distance at that time.
//   - Otherwise it carries on at the measured speed.
// Real clouds slow down or speed up in the solar wind on the way.
import { AU_KM, SUN_RADIUS_KM } from './constants.ts';
import type { Eruption } from './types.ts';

/** Where NASA takes its measurements, as a fraction of Earth's distance from the Sun. */
export const MEASURED_AT_AU = (21.5 * SUN_RADIUS_KM) / AU_KM;
/** A good distance at which to show a cloud off: clear of the Sun, short of Earth. */
export const SHOWN_AT_AU = 0.55;
/** Past this the view stops following a cloud: a little beyond the orbit of Mars. */
export const FOLLOWED_TO_AU = 1.7;

/** True when there is enough to draw the eruption: a direction and a pace. */
export const canDraw = (e: Eruption): boolean =>
  e.lonDeg !== null && e.latDeg !== null && (e.speedKms !== null || e.earthArrivalAt !== null);

/**
 * Distance of the leading edge from the Sun's centre, in units of Earth's
 * distance (AU). Null before the eruption starts, when there is no pace to
 * go by, or once it is past the part of space the view shows.
 */
export function eruptionDistanceAu(e: Eruption, ms: number): number | null {
  const startMs = Date.parse(e.startAt);
  if (ms < startMs) return null;
  const sunAu = SUN_RADIUS_KM / AU_KM;
  // The moment it crossed the measuring line, or an estimate from its speed.
  let crossMs = e.measuredAt ? Date.parse(e.measuredAt) : NaN;
  if (!(crossMs > startMs)) {
    if (e.speedKms === null) return null;
    crossMs = startMs + (((MEASURED_AT_AU - sunAu) * AU_KM) / e.speedKms) * 1000;
  }
  let au: number;
  if (ms <= crossMs) {
    au = sunAu + ((MEASURED_AT_AU - sunAu) * (ms - startMs)) / (crossMs - startMs);
  } else {
    const arrivalMs = e.earthArrivalAt ? Date.parse(e.earthArrivalAt) : NaN;
    const auPerMs =
      arrivalMs > crossMs
        ? (1 - MEASURED_AT_AU) / (arrivalMs - crossMs)
        : e.speedKms !== null
          ? e.speedKms / AU_KM / 1000
          : null;
    if (auPerMs === null) return null;
    au = MEASURED_AT_AU + (ms - crossMs) * auPerMs;
  }
  return au <= FOLLOWED_TO_AU ? au : null;
}

/**
 * Unit vector of a direction given the way NASA gives it: latitude north of
 * the Sun's equator and longitude west of the Sun-Earth line. Axes: +X from
 * the Sun to Earth, +Y solar north, so west (to the right of the Sun as seen
 * from Earth) is -Z.
 */
export function directionVector(latDeg: number, lonDeg: number): [number, number, number] {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  return [Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon)];
}

/** Angle between an eruption's direction and the Sun-Earth line, degrees. */
export function angleFromEarthDeg(latDeg: number, lonDeg: number): number {
  return (Math.acos(Math.min(1, Math.max(-1, directionVector(latDeg, lonDeg)[0]))) * 180) / Math.PI;
}

/** "23° west and 12° north of the Sun–Earth line" */
export function directionWords(latDeg: number, lonDeg: number): string {
  const part = (deg: number, positive: string, negative: string): string | null =>
    Math.round(Math.abs(deg)) === 0
      ? null
      : `${Math.round(Math.abs(deg))}\u00b0 ${deg > 0 ? positive : negative}`;
  // Past 90 degrees either way it left the far side of the Sun.
  const behind = Math.abs(lonDeg) > 90;
  const parts = [part(lonDeg, 'west', 'east'), part(latDeg, 'north', 'south')].filter(Boolean);
  if (parts.length === 0) return 'straight along the Sun\u2013Earth line';
  return `${parts.join(' and ')} of the Sun\u2013Earth line${behind ? ', from the far side of the Sun' : ''}`;
}

/**
 * The moment an eruption's leading edge is a given distance out (AU), or null
 * if it never gets there in the part of space the view shows.
 */
export function eruptionTimeAtAu(e: Eruption, au: number): number | null {
  const startMs = Date.parse(e.startAt);
  let lo = startMs;
  let hi = startMs + 30 * 86_400_000;
  const far = (ms: number): boolean => {
    const d = eruptionDistanceAu(e, ms);
    return d === null || d >= au;
  };
  if (eruptionDistanceAu(e, startMs) === null || !far(hi)) return null;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (far(mid)) hi = mid;
    else lo = mid;
  }
  const d = eruptionDistanceAu(e, lo);
  return d !== null && Math.abs(d - au) < 0.01 ? Math.round(hi) : null;
}
