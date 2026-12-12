import { describe, expect, it } from 'vitest';
import {
  airlinerTime,
  earthDiameters,
  energyComparison,
  impactEnergyMt,
  impactSpeedKms,
  LANDMARKS,
  lightTime,
  likelyBurnsUp,
  plainDuration,
  plainEnergy,
  REFERENCE,
  sizeComparison,
  timesAroundEarth,
  tripAtSpeed,
} from '../../src/shared/compare.ts';
import { LUNAR_DISTANCE_KM } from '../../src/shared/constants.ts';

describe('reference values', () => {
  it('lists landmarks smallest to largest, each with a source', () => {
    const sizes = LANDMARKS.map((l) => l.meters);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    for (const l of LANDMARKS) expect(l.source).toMatch(/^https:\/\//);
    expect(new Set(LANDMARKS.map((l) => l.id)).size).toBe(LANDMARKS.length);
  });

  it('gives every reference a source', () => {
    for (const ref of Object.values(REFERENCE)) expect(ref.source).toMatch(/^https:\/\//);
  });
});

describe('sizeComparison', () => {
  it.each([
    [1.7, 'about the size of an adult'],
    [12, 'about the size of a city bus'],
    [18, 'about one and a half times as long as a city bus'],
    [24, 'about twice as long as a city bus'],
    [30, 'about 3 times as long as a city bus'],
    [40, 'about half as long as a Boeing 747'],
    [100, 'about the size of a football pitch'],
    [330, 'about the size of the Eiffel Tower'],
    [600, 'about one and a half times as tall as the Empire State Building'],
    [912, 'about the size of the Burj Khalifa'],
    [1700, 'about two-thirds as long as the Golden Gate Bridge'],
    [5000, 'about half as tall as Mount Everest'],
    [60_000, 'about 3 times as long as Manhattan'],
  ])('%d m is %s', (meters, text) => {
    expect(sizeComparison(meters).text).toBe(text);
  });

  it('never divides by a tiny landmark for a tiny rock', () => {
    const tiny = sizeComparison(0.3);
    expect(tiny.landmark.id).toBe('person');
    expect(tiny.text).toBe('about a sixth as tall as an adult');
  });
});

describe('distance comparisons', () => {
  it('gives light-time', () => {
    expect(lightTime(LUNAR_DISTANCE_KM).text).toBe('1.3 light-seconds');
    expect(lightTime(149_597_870.7).text).toBe('8.3 light-minutes'); // the Sun
    expect(lightTime(0.5 * 149_597_870.7).text).toBe('4.2 light-minutes');
  });

  it('gives airliner travel time', () => {
    // 227,000 km at 900 km/h is 252 hours.
    expect(airlinerTime(227_000).hours).toBeCloseTo(252.2, 1);
    expect(airlinerTime(227_000).text).toBe('11 days nonstop by airliner');
    expect(airlinerTime(LUNAR_DISTANCE_KM).text).toBe('18 days nonstop by airliner');
    expect(airlinerTime(57_000_000).text).toBe('7 years nonstop by airliner');
  });

  it('gives laps of the Earth and Earth widths', () => {
    expect(timesAroundEarth(227_000).text).toBe('5.7 times around the Earth');
    expect(timesAroundEarth(1_752_000).text).toBe('44 times around the Earth');
    expect(earthDiameters(227_000)).toBeCloseTo(17.8, 1);
  });
});

describe('speed and durations', () => {
  it('turns a speed into a familiar trip', () => {
    expect(tripAtSpeed(7.42).text).toBe('New York to London in 13 minutes');
    expect(tripAtSpeed(30).text).toBe('New York to London in 3 minutes');
  });

  it('words durations plainly', () => {
    expect(plainDuration(0.4)).toBe('under a second');
    expect(plainDuration(1)).toBe('1 second');
    expect(plainDuration(45)).toBe('45 seconds');
    expect(plainDuration(60 * 60)).toBe('60 minutes');
    expect(plainDuration(3 * 3600)).toBe('3 hours');
    expect(plainDuration(86_400 * 400)).toBe('13 months');
    expect(plainDuration(86_400 * 365.25 * 7.2)).toBe('7 years');
  });
});

describe('hypothetical impact energy', () => {
  it('adds Earth\u2019s gravity to the approach speed', () => {
    expect(impactSpeedKms(0)).toBeCloseTo(11.186, 3);
    expect(impactSpeedKms(15)).toBeCloseTo(18.71, 2);
  });

  it('reproduces Chelyabinsk to the right order: ~19 m at ~19 km/s is ~0.4 Mt', () => {
    const mt = impactEnergyMt(19, 19);
    expect(mt).toBeGreaterThan(0.3);
    expect(mt).toBeLessThan(0.6);
    expect(energyComparison(mt)).toBe('about the same as the 2013 Chelyabinsk airburst');
  });

  it('scales with the cube of size and the square of speed', () => {
    expect(impactEnergyMt(40, 20) / impactEnergyMt(20, 20)).toBeCloseTo(8, 6);
    expect(impactEnergyMt(20, 40) / impactEnergyMt(20, 20)).toBeCloseTo(4, 6);
  });

  it('describes energies in words', () => {
    expect(plainEnergy(0.044)).toBe('about 44 kilotons of TNT');
    expect(plainEnergy(1)).toBe('about 1 megaton of TNT');
    expect(plainEnergy(123)).toBe('about 120 megatons of TNT');
    expect(energyComparison(0.01)).toBe('a small fraction of the 2013 Chelyabinsk airburst');
    expect(energyComparison(0.22)).toBe('about half of the 2013 Chelyabinsk airburst');
    expect(energyComparison(10)).toBe('in the range estimated for the 1908 Tunguska airburst');
    expect(energyComparison(440)).toBe('about 1,000 times the 2013 Chelyabinsk airburst');
  });

  it('knows which rocks NASA says most likely burn up', () => {
    expect(likelyBurnsUp(10)).toBe(true);
    expect(likelyBurnsUp(25)).toBe(false);
  });
});
