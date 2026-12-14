// Turns normalized data into the one-sentence headline shown on the home
// page and at the top of each feature. Pure functions, unit tested.
import { EARTH_RADIUS_KM } from './constants.ts';
import type { AsteroidsData, Flyby } from './types.ts';

/**
 * True when even JPL's 3-sigma closest distance is well clear of Earth
 * (more than two Earth radii from the centre). Only then do we say "miss"
 * without qualification.
 */
export const isCertainMiss = (f: Flyby): boolean => f.missMinKm > 2 * EARTH_RADIUS_KM;

/**
 * "0.6", "4.6", "28", "165": one decimal under 10, none above. Under 0.1,
 * two significant figures ("0.026"), so a very close pass never reads "0.0".
 */
export const formatLd = (ld: number): string => {
  if (ld > 0 && ld < 0.1) {
    const close = ld.toPrecision(2);
    if (Number(close) < 0.1) return close;
  }
  const tenths = Math.round(ld * 10) / 10;
  return tenths < 10 ? tenths.toFixed(1) : String(Math.round(ld));
};

export const closestFlyby = (flybys: Flyby[]): Flyby | null =>
  flybys.reduce<Flyby | null>((best, f) => (!best || f.missKm < best.missKm ? f : best), null);

export function asteroidHeadline(data: AsteroidsData): string {
  const { flybys } = data;
  const closest = closestFlyby(flybys);
  if (!closest) return 'No known asteroids pass near Earth in the next 7 days.';

  const count =
    flybys.length === 1 ? '1 asteroid passes Earth' : `${flybys.length} asteroids pass Earth`;
  const ld = formatLd(closest.missLd);
  const unit = ld === '1.0' ? 'Moon distance' : 'Moon distances';
  const where =
    closest.missLd < 1
      ? `passes ${ld} ${unit} away, inside the Moon's orbit`
      : `misses by ${ld} ${unit}`;
  const subject = flybys.length === 1 ? `It, ${closest.name},` : `The closest, ${closest.name},`;

  const allMiss = flybys.every(isCertainMiss);
  const reassurance = !allMiss ? '' : flybys.length === 1 ? ' It will not hit.' : ' None will hit.';

  return `${count} this week. ${subject} ${where}.${reassurance}`;
}
