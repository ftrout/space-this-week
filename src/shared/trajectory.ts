// Where each asteroid is at a given moment, and how distance maps to the
// scene. Pure maths, shared by the 3D view, the tour and the tests.
//
// What is real: the miss distance, the speed, and the time of closest
// approach, all from JPL. Near closest approach the path relative to Earth
// is close to a straight line, so distance(t) = sqrt(miss² + (speed·Δt)²).
//
// What is illustrative: the DIRECTION each asteroid comes from. JPL's
// close-approach table does not include it, so we derive a stable direction
// from the object's name. The UI says so.
import { EARTH_RADIUS_KM, LUNAR_DISTANCE_KM, MS_PER_DAY } from './constants.ts';
import type { Flyby } from './types.ts';

export type Vec3 = readonly [number, number, number];

/** The distance rings drawn in the scene, in lunar distances. */
export const RING_LD = [1, 10, 100] as const;

// One uniform log scale for distance from Earth's centre: every factor of 10
// in real distance is UNITS_PER_DECADE in the scene.
const UNITS_PER_DECADE = 2;
const RADIUS_AT_1_LD = 4.6;

/** Scene radius for a real distance from Earth's centre. */
export function logRadius(km: number): number {
  const ld = Math.max(km, EARTH_RADIUS_KM) / LUNAR_DISTANCE_KM;
  return RADIUS_AT_1_LD + UNITS_PER_DECADE * Math.log10(ld);
}

/** Earth is drawn where its surface falls on the same log scale (about 1.04). */
export const EARTH_SCENE_RADIUS = logRadius(EARTH_RADIUS_KM);

/** FNV-1a, 32 bit. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a small seeded random number generator, 0 <= n < 1. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEG = Math.PI / 180;

/**
 * A stable, made-up orientation for a flyby: the unit vector from Earth to
 * the closest-approach point, and the unit direction of travel (at right
 * angles to it). Most asteroids orbit near the plane of the planets, so both
 * stay within a few tens of degrees of the scene's horizontal plane.
 */
export function flybyFrame(id: string): { miss: Vec3; travel: Vec3 } {
  const rand = seeded(hash(id));
  const azimuth = rand() * 2 * Math.PI;
  const elevation = (rand() - 0.5) * 2 * 30 * DEG;
  const tilt = (rand() - 0.5) * 2 * 35 * DEG + (rand() < 0.5 ? Math.PI : 0);

  const ce = Math.cos(elevation);
  const miss: Vec3 = [Math.cos(azimuth) * ce, Math.sin(elevation), Math.sin(azimuth) * ce];
  // Two unit vectors at right angles to `miss`: one horizontal, one "up-ish".
  const t1: Vec3 = [-Math.sin(azimuth), 0, Math.cos(azimuth)];
  const t2: Vec3 = [
    miss[1] * t1[2] - miss[2] * t1[1],
    miss[2] * t1[0] - miss[0] * t1[2],
    miss[0] * t1[1] - miss[1] * t1[0],
  ];
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const travel: Vec3 = [ct * t1[0] + st * t2[0], ct * t1[1] + st * t2[1], ct * t1[2] + st * t2[2]];
  return { miss, travel };
}

/** Kilometres travelled along the path since closest approach (negative before). */
const alongKm = (f: Flyby, tMs: number): number =>
  (f.speedKms * (tMs - Date.parse(f.approachAt))) / 1000;

/** Real distance from Earth's centre at time `tMs`, km. */
export function distanceKm(f: Flyby, tMs: number): number {
  return Math.hypot(f.missKm, alongKm(f, tMs));
}

/** Position in scene units at time `tMs`. */
export function scenePosition(f: Flyby, tMs: number, frame = flybyFrame(f.id)): Vec3 {
  const along = alongKm(f, tMs);
  const x = frame.miss[0] * f.missKm + frame.travel[0] * along;
  const y = frame.miss[1] * f.missKm + frame.travel[1] * along;
  const z = frame.miss[2] * f.missKm + frame.travel[2] * along;
  const km = Math.hypot(x, y, z);
  const scale = logRadius(km) / km;
  return [x * scale, y * scale, z * scale];
}

/**
 * Points along the path for drawing, from `days` before to `days` after
 * closest approach. Samples bunch up near closest approach, where the path
 * bends most on a log scale.
 */
export function pathPoints(f: Flyby, days: number, count: number): Vec3[] {
  const frame = flybyFrame(f.id);
  const tca = Date.parse(f.approachAt);
  const points: Vec3[] = [];
  for (let i = 0; i < count; i++) {
    const s = (i / (count - 1)) * 2 - 1; // -1 .. 1
    points.push(scenePosition(f, tca + Math.sign(s) * Math.abs(s) ** 3 * days * MS_PER_DAY, frame));
  }
  return points;
}
