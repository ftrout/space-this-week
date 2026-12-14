// Numbers with units, in metric or imperial. Value and unit are returned
// separately so the UI can set both in the mono face.

export type UnitSystem = 'metric' | 'imperial';

export interface Quantity {
  value: string;
  unit: string;
}

export const quantityText = (q: Quantity): string => `${q.value} ${q.unit}`;

const KM_PER_MILE = 1.609344;
const KM2_PER_SQUARE_MILE = KM_PER_MILE ** 2;
const ACRES_PER_SQUARE_MILE = 640;
const M_PER_FOOT = 0.3048;

/** Round to `figures` significant figures. */
export function sig(n: number, figures: number): number {
  if (n === 0 || !Number.isFinite(n)) return n;
  const scale = 10 ** (figures - 1 - Math.floor(Math.log10(Math.abs(n))));
  return Math.round(n * scale) / scale;
}

const group = (n: number, maxDecimals = 0): string =>
  n.toLocaleString('en-US', { maximumFractionDigits: maxDecimals });

/** "227,000 km", "1.75 million km", "46.2 million mi" */
export function formatDistance(km: number, system: UnitSystem): Quantity {
  const unit = system === 'metric' ? 'km' : 'mi';
  const n = sig(system === 'metric' ? km : km / KM_PER_MILE, 3);
  if (n >= 1e6) return { value: `${group(sig(n / 1e6, 3), 2)} million`, unit };
  return { value: group(n), unit };
}

/** One length: "912 m", "1.2 km", "39 ft", "0.57 mi". */
function length(m: number, system: UnitSystem, figures: number): Quantity {
  if (system === 'metric') {
    return m >= 1000
      ? { value: group(sig(m / 1000, figures), 2), unit: 'km' }
      : { value: group(sig(m, figures), m < 10 ? 1 : 0), unit: 'm' };
  }
  const ft = m / M_PER_FOOT;
  return ft >= 5280
    ? { value: group(sig(ft / 5280, figures), 2), unit: 'mi' }
    : { value: group(sig(ft, figures), ft < 10 ? 1 : 0), unit: 'ft' };
}

/**
 * A size or size range: "912 m" when measured, "12\u201327 m" when estimated.
 * Estimates get two significant figures: they are not known better than that.
 */
export function formatSize(minM: number, maxM: number, system: UnitSystem): Quantity {
  if (minM === maxM) return length(minM, system, 3);
  const hi = length(maxM, system, 2);
  // Express the low end in the high end's unit so the range reads as one.
  const perUnit = { m: 1, km: 1000, ft: M_PER_FOOT, mi: M_PER_FOOT * 5280 }[hi.unit as 'm'];
  const lo = sig(minM / perUnit, 2);
  return { value: `${group(lo, lo < 10 ? 1 : 0)}\u2013${hi.value}`, unit: hi.unit };
}

/** "7.4 km/s" or "16,600 mph" */
export function formatSpeed(kms: number, system: UnitSystem): Quantity {
  if (system === 'metric') return { value: group(sig(kms, 3), 2), unit: 'km/s' };
  return { value: group(sig((kms * 3600) / KM_PER_MILE, 3)), unit: 'mph' };
}

/** A speed people know from the road: "27,600 km/h" or "17,200 mph". */
export function formatSpeedPerHour(kms: number, system: UnitSystem): Quantity {
  const kmh = kms * 3600;
  return system === 'metric'
    ? { value: group(sig(kmh, 3)), unit: 'km/h' }
    : { value: group(sig(kmh / KM_PER_MILE, 3)), unit: 'mph' };
}

/** The same speed by the second: "7.67 km/s" or "4.77 mi/s". */
export function formatSpeedPerSecond(kms: number, system: UnitSystem): Quantity {
  return system === 'metric'
    ? { value: group(sig(kms, 3), 2), unit: 'km/s' }
    : { value: group(sig(kms / KM_PER_MILE, 3), 2), unit: 'mi/s' };
}

/** A distance on Earth: "2,340 km", "1,450 mi". */
export function formatKm(km: number, system: UnitSystem): Quantity {
  return system === 'metric'
    ? { value: group(sig(km, 3)), unit: 'km' }
    : { value: group(sig(km / KM_PER_MILE, 3)), unit: 'mi' };
}

/** Wind speed: "232 km/h" or "144 mph". */
export function formatWind(kmh: number, system: UnitSystem): Quantity {
  return system === 'metric'
    ? { value: group(sig(kmh, 3)), unit: 'km/h' }
    : { value: group(sig(kmh / KM_PER_MILE, 3)), unit: 'mph' };
}

/**
 * An area: "4.4 km\u00b2" or "2,400 km\u00b2"; in US units "1,090 acres" for
 * anything under 10 square miles (how US fire agencies report) and
 * "927 sq mi" above.
 */
export function formatArea(km2: number, system: UnitSystem): Quantity {
  /** Enough decimals that a small area never shows as "0": 0.4 acres, 0.004 km². */
  const small = (n: number, decimals: number): string =>
    group(sig(n, 3), n > 0 && n < 1 ? Math.max(decimals, 2 - Math.floor(Math.log10(n))) : decimals);
  if (system === 'metric') return { value: small(km2, km2 < 100 ? 2 : 0), unit: 'km\u00b2' };
  const squareMiles = km2 / KM2_PER_SQUARE_MILE;
  return squareMiles < 10
    ? { value: small(squareMiles * ACRES_PER_SQUARE_MILE, 0), unit: 'acres' }
    : { value: group(sig(squareMiles, 3)), unit: 'sq mi' };
}
