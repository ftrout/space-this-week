// Visitor preferences, remembered on this device only.
import type { UnitSystem } from '../../shared/units.ts';

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // private mode or storage disabled
  }
};
const write = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not being able to remember a preference is fine.
  }
};

/** Countries that use miles and feet day to day. */
const IMPERIAL_REGIONS = new Set(['US', 'LR', 'MM']);

export function getUnits(): UnitSystem {
  const saved = read('stw.units');
  if (saved === 'metric' || saved === 'imperial') return saved;
  let region: string | undefined;
  try {
    region = new Intl.Locale(navigator.language).maximize().region;
  } catch {
    region = undefined;
  }
  return region && IMPERIAL_REGIONS.has(region) ? 'imperial' : 'metric';
}
export const setUnits = (units: UnitSystem): void => write('stw.units', units);

/** Has this visitor already seen (or skipped) a feature's guided tour? */
export const tourSeen = (feature: string): boolean => read(`stw.tour.${feature}`) === 'seen';
export const markTourSeen = (feature: string): void => write(`stw.tour.${feature}`, 'seen');

export const prefersReducedMotion = (): boolean =>
  matchMedia('(prefers-reduced-motion: reduce)').matches;

export const storage = { read, write };
