// Numbers with units, in metric or imperial. Value and unit are returned
// separately so the UI can set both in the mono face.

export type UnitSystem = 'metric' | 'imperial';

export interface Quantity {
  value: string;
  unit: string;
}

export const quantityText = (q: Quantity): string => `${q.value} ${q.unit}`;

const KM_PER_MILE = 1.609344;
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
