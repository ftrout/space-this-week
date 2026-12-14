// Where the Sun and Moon are, roughly, so the scene's lighting, Earth's tilt
// and the Moon's phase match the date on the timeline. The Sun is good to
// about 0.1° (it also decides when it is dark enough for an aurora); the Moon
// uses mean motion, good to a few degrees, which is plenty for a drawing.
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

/**
 * The Sun's apparent longitude along Earth's orbital plane, degrees: its mean
 * longitude corrected for Earth's elliptical orbit. USNO, good to about 0.01°.
 * https://aa.usno.navy.mil/faq/sun_approx
 */
export function sunLongitudeDeg(ms: number): number {
  const d = daysSinceJ2000(ms);
  const g = (357.529 + 0.98560028 * d) * DEG; // mean anomaly
  return wrap360(280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g));
}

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

/**
 * Longitude on Earth where the Sun is overhead, -180..180 (east positive): the
 * Sun's right ascension less the sidereal angle. Noon by the clock is off by
 * up to 16 minutes (the equation of time), about 4° of longitude.
 */
export function subsolarLongitudeDeg(ms: number): number {
  const l = sunLongitudeDeg(ms) * DEG;
  const e = (23.439 - 0.00000036 * daysSinceJ2000(ms)) * DEG;
  const rightAscension = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / DEG;
  return wrap360(rightAscension - siderealAngleDeg(ms) + 180) - 180;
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
