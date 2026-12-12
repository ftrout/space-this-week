// Small-sphere geometry for the globe: distances and directions on Earth.
import { EARTH_RADIUS_KM } from './constants.ts';

const DEG = Math.PI / 180;

export interface LatLon {
  lat: number;
  lon: number;
}

/** Great-circle distance between two points, km (haversine, spherical Earth). */
export function distanceKm(a: LatLon, b: LatLon): number {
  const dLat = (b.lat - a.lat) * DEG;
  const dLon = (b.lon - a.lon) * DEG;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Length of a path through the points in order, km. */
export function pathLengthKm(points: readonly LatLon[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distanceKm(points[i - 1]!, points[i]!);
  return total;
}

/**
 * Unit vector for a point on the globe. +Y is the north pole, +Z is 0\u00b0E on
 * the equator and +X is 90\u00b0E. (The Earth scene turns its sphere a quarter
 * turn so the map lines up with this.)
 */
export function toUnitVector({ lat, lon }: LatLon): [x: number, y: number, z: number] {
  const cosLat = Math.cos(lat * DEG);
  return [cosLat * Math.sin(lon * DEG), Math.sin(lat * DEG), cosLat * Math.cos(lon * DEG)];
}

/** The point a fraction `t` (0..1) of the way from `a` to `b` along the great circle. */
export function interpolate(a: LatLon, b: LatLon, t: number): LatLon {
  const va = toUnitVector(a);
  const vb = toUnitVector(b);
  const dot = Math.min(1, Math.max(-1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]));
  const angle = Math.acos(dot);
  if (angle < 1e-9) return { ...a };
  const wa = Math.sin((1 - t) * angle) / Math.sin(angle);
  const wb = Math.sin(t * angle) / Math.sin(angle);
  const x = wa * va[0] + wb * vb[0];
  const y = wa * va[1] + wb * vb[1];
  const z = wa * va[2] + wb * vb[2];
  return { lat: Math.asin(Math.min(1, Math.max(-1, y))) / DEG, lon: Math.atan2(x, z) / DEG };
}

/** The point reached by going an angle (at Earth's centre) from a place on a compass bearing. */
export function destination(from: LatLon, bearingDeg: number, angleDeg: number): LatLon {
  const lat1 = from.lat * DEG;
  const a = angleDeg * DEG;
  const b = bearingDeg * DEG;
  const sinLat = Math.sin(lat1) * Math.cos(a) + Math.cos(lat1) * Math.sin(a) * Math.cos(b);
  const lat2 = Math.asin(Math.min(1, Math.max(-1, sinLat)));
  const lon2 =
    from.lon * DEG +
    Math.atan2(Math.sin(b) * Math.sin(a) * Math.cos(lat1), Math.cos(a) - Math.sin(lat1) * sinLat);
  return { lat: lat2 / DEG, lon: ((((lon2 / DEG) % 360) + 540) % 360) - 180 };
}

/** A circle on the globe: every point an angle from the centre, starting north, clockwise. */
export function circleAround(centre: LatLon, angleDeg: number, points = 72): LatLon[] {
  return Array.from({ length: points }, (_, i) =>
    destination(centre, (i / points) * 360, angleDeg),
  );
}

/**
 * The latitude of the edge of night along a meridian, for the place where the
 * Sun is overhead. Night lies on the side of it away from the Sun's latitude.
 */
export function terminatorLatitudeDeg(lonDeg: number, sun: LatLon): number {
  // A Sun exactly over the equator would make the edge two straight meridians.
  const decl = (Math.abs(sun.lat) < 0.1 ? (sun.lat < 0 ? -0.1 : 0.1) : sun.lat) * DEG;
  return Math.atan(-Math.cos((lonDeg - sun.lon) * DEG) / Math.tan(decl)) / DEG;
}

/** "26.0\u00b0S, 171.6\u00b0E" */
export function formatLatLon({ lat, lon }: LatLon): string {
  const part = (v: number, pos: string, neg: string): string =>
    `${Math.abs(v).toFixed(1)}\u00b0${v >= 0 ? pos : neg}`;
  return `${part(lat, 'N', 'S')}, ${part(lon, 'E', 'W')}`;
}

/** Latitude where the Sun is overhead (its declination), degrees. Good to about a degree. */
export function subsolarLatitudeDeg(sunLongitudeDeg: number): number {
  return Math.asin(Math.sin(23.44 * DEG) * Math.sin(sunLongitudeDeg * DEG)) / DEG;
}
