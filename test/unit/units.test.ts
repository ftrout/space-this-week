import { describe, expect, it } from 'vitest';
import {
  formatDistance,
  formatSize,
  formatArea,
  formatKm,
  formatSpeed,
  formatWind,
  quantityText,
  sig,
} from '../../src/shared/units.ts';

const d = (km: number, s: 'metric' | 'imperial') => quantityText(formatDistance(km, s));
const size = (a: number, b: number, s: 'metric' | 'imperial') => quantityText(formatSize(a, b, s));

describe('units', () => {
  it('rounds to significant figures', () => {
    expect(sig(227_043, 3)).toBe(227_000);
    expect(sig(0.059_32, 2)).toBe(0.059);
    expect(sig(0, 3)).toBe(0);
  });

  it('formats distances', () => {
    expect(d(227_043, 'metric')).toBe('227,000 km');
    expect(d(227_043, 'imperial')).toBe('141,000 mi');
    expect(d(1_752_340, 'metric')).toBe('1.75 million km');
    expect(d(57_325_107, 'metric')).toBe('57.3 million km');
    expect(d(57_325_107, 'imperial')).toBe('35.6 million mi');
    expect(d(999_600, 'metric')).toBe('1 million km');
  });

  it('formats sizes: a range when estimated, one value when measured', () => {
    expect(size(12.3, 27.4, 'metric')).toBe('12\u201327 m');
    expect(size(12.3, 27.4, 'imperial')).toBe('40\u201390 ft');
    expect(size(1.4, 3.2, 'metric')).toBe('1.4\u20133.2 m');
    expect(size(104.8, 234.4, 'metric')).toBe('100\u2013230 m');
    expect(size(912, 912, 'metric')).toBe('912 m');
    expect(size(912, 912, 'imperial')).toBe('2,990 ft');
    expect(size(700, 1600, 'metric')).toBe('0.7\u20131.6 km');
    expect(size(2400, 2400, 'imperial')).toBe('1.49 mi');
  });

  it('formats speeds', () => {
    expect(quantityText(formatSpeed(7.4198, 'metric'))).toBe('7.42 km/s');
    expect(quantityText(formatSpeed(7.4198, 'imperial'))).toBe('16,600 mph');
    expect(quantityText(formatSpeed(15.908, 'metric'))).toBe('15.9 km/s');
  });

  it('formats distances on Earth and wind', () => {
    expect(quantityText(formatKm(2337, 'metric'))).toBe('2,340 km');
    expect(quantityText(formatKm(2337, 'imperial'))).toBe('1,450 mi');
    expect(quantityText(formatWind(232, 'metric'))).toBe('232 km/h');
    expect(quantityText(formatWind(232, 'imperial'))).toBe('144 mph');
    expect(quantityText(formatWind(46, 'imperial'))).toBe('29 mph');
  });

  it('formats areas: acres for small US figures, as fire agencies report them', () => {
    expect(quantityText(formatArea(4.4, 'metric'))).toBe('4.4 km\u00b2');
    expect(quantityText(formatArea(10.93, 'metric'))).toBe('10.9 km\u00b2');
    expect(quantityText(formatArea(2401, 'metric'))).toBe('2,400 km\u00b2');
    // The fixture's planned burn was reported as 1,088 acres
    expect(quantityText(formatArea(4.4, 'imperial'))).toBe('1,090 acres');
    expect(quantityText(formatArea(30, 'imperial'))).toBe('12 sq mi');
    expect(quantityText(formatArea(2401, 'imperial'))).toBe('927 sq mi');
    // A small planned burn is never "0".
    expect(quantityText(formatArea(0.004, 'metric'))).toBe('0.004 km\u00b2');
    expect(quantityText(formatArea(0.0016, 'imperial'))).toBe('0.395 acres');
    expect(quantityText(formatArea(0.5, 'metric'))).toBe('0.5 km\u00b2');
  });
});
