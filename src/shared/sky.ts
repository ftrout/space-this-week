// Where the Sun and Moon are, roughly, so the scene's lighting, Earth's tilt
// and the Moon's phase match the date on the timeline. Mean-motion formulas:
// good to a few degrees, which is plenty for a drawing.
// Source: Astronomical Almanac low-precision formulas / Meeus, Astronomical
// Algorithms, ch. 25 and 47. https://aa.usno.navy.mil/faq/sun_approx
//
// Scene frame: +X points from Earth to the Sun, +Y is north of the plane of
// Earth's orbit, and angles in that plane run counter-clockwise seen from
// the north (from +X toward -Z).
import { MS_PER_DAY } from './constants.ts';
import type { Vec3 } from './trajectory.ts';

const DEG = Math.PI / 180;
/** Tilt of Earth's axis. */
const OBLIQUITY_DEG = 23.44;
/** Unix time of the J2000.0 epoch, 2000-01-01T12:00:00Z. */
const J2000_MS = 946_728_000_000;

const wrap360 = (deg: number): number => ((deg % 360) + 360) % 360;
export const daysSinceJ2000 = (ms: number): number => (ms - J2000_MS) / MS_PER_DAY;

/** The Sun's mean longitude along Earth's orbital plane, degrees. */
export const sunLongitudeDeg = (ms: number): number =>
  wrap360(280.46 + 0.9856474 * daysSinceJ2000(ms));

/**
 * How far Earth has turned against the stars (Greenwich mean sidereal time as
 * an angle), degrees. The star at right ascension `ra` is overhead at
 * longitude `ra - siderealAngleDeg`. USNO: GMST = 18.697374558 +
 * 24.06570982441908 D hours, D in days since J2000.0.
 * https://aa.usno.navy.mil/faq/GAST
 */
export const siderealAngleDeg = (ms: number): number =>
  wrap360((18.697374558 + 24.06570982441908 * daysSinceJ2000(ms)) * 15);

/** Angle from the Sun to the Moon as seen from Earth: 0 new, 180 full. */
export const moonElongationDeg = (ms: number): number =>
  wrap360(297.8502 + 12.19074912 * daysSinceJ2000(ms));

/** Longitude on Earth where the Sun is overhead, -180..180 (east positive). */
export function subsolarLongitudeDeg(ms: number): number {
  const hours = (ms % MS_PER_DAY) / 3_600_000;
  return (((((12 - hours) * 15 + 180) % 360) + 360) % 360) - 180;
}

/** Unit vector of Earth's north pole in the scene frame. */
export function earthPole(ms: number): Vec3 {
  // The pole leans toward where the Sun stands at the June solstice (90°).
  const fromSun = (90 - sunLongitudeDeg(ms)) * DEG;
  const lean = Math.sin(OBLIQUITY_DEG * DEG);
  return [lean * Math.cos(fromSun), Math.cos(OBLIQUITY_DEG * DEG), -lean * Math.sin(fromSun)];
}

/** Unit vector from Earth to the Moon in the scene frame (in the orbital plane). */
export function moonDirection(ms: number): Vec3 {
  const a = moonElongationDeg(ms) * DEG;
  return [Math.cos(a), 0, -Math.sin(a)];
}
