import { describe, expect, it } from 'vitest';
import {
  earthPole,
  moonDirection,
  moonElongationDeg,
  siderealAngleDeg,
  subsolarLongitudeDeg,
  sunLongitudeDeg,
} from '../../src/shared/sky.ts';
import { subsolarLatitudeDeg } from '../../src/shared/geo.ts';
import { subsolarPoint } from '../../src/shared/orbit.ts';
import { gstime } from '../../src/shared/sgp4.ts';

const at = (iso: string): number => Date.parse(iso);
/** Smallest difference between two angles, degrees. */
const apart = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);

// Checked against the published 2026 equinox, solstice and Moon-phase times.
// The formulas are mean-motion approximations, so a few degrees of slack.
describe('sky', () => {
  it('turns the Earth against the stars as the orbit library does', () => {
    for (const iso of ['2000-01-01T12:00:00Z', '2026-12-12T20:00:00Z', '2031-07-04T03:17:00Z']) {
      const library = (gstime(new Date(at(iso))) * 180) / Math.PI;
      expect(apart(siderealAngleDeg(at(iso)), library)).toBeLessThan(0.01);
    }
  });

  it('puts the Sun at the right point of the year', () => {
    expect(apart(sunLongitudeDeg(at('2026-03-20T14:46:00Z')), 0)).toBeLessThan(3);
    expect(apart(sunLongitudeDeg(at('2026-06-21T08:24:00Z')), 90)).toBeLessThan(3);
    expect(apart(sunLongitudeDeg(at('2026-12-21T20:50:00Z')), 270)).toBeLessThan(3);
  });

  it('gets the Moon phase right to within about half a day', () => {
    expect(apart(moonElongationDeg(at('2026-12-09T00:52:00Z')), 0)).toBeLessThan(8); // new
    expect(apart(moonElongationDeg(at('2026-12-17T05:43:00Z')), 90)).toBeLessThan(8); // first quarter
    expect(apart(moonElongationDeg(at('2026-12-24T01:28:00Z')), 180)).toBeLessThan(8); // full
  });

  it('puts the Sun overhead where the orbit library does, equation of time included', () => {
    // Noon by the clock is not when the Sun is highest: on 3 November the Sun
    // is about 16 minutes ahead, on 11 February about 14 behind.
    for (const iso of [
      '2026-02-11T12:00:00Z',
      '2026-06-21T18:00:00Z',
      '2026-11-03T12:00:00Z',
      '2026-12-12T06:00:00Z',
      '2031-07-04T00:00:00Z',
    ]) {
      const sun = subsolarPoint(at(iso));
      expect(apart(subsolarLongitudeDeg(at(iso)), sun.lon)).toBeLessThan(0.05);
      expect(Math.abs(subsolarLatitudeDeg(sunLongitudeDeg(at(iso))) - sun.lat)).toBeLessThan(0.05);
    }
    // USNO: the Sun crosses the meridian of New York (74.01° W) at 11:50 AM EST
    // on 13 December 2026 (16:50Z); by the clock alone it would be about 11:56.
    // https://aa.usno.navy.mil/api/rstt/oneday?date=2026-12-13&coords=40.71,-74.01&tz=-5
    expect(apart(subsolarLongitudeDeg(at('2026-12-13T16:50:00Z')), -74.01)).toBeLessThan(0.25);
    // At noon UTC the Sun is already west of Greenwich on 3 November, not yet there on 11 February.
    expect(subsolarLongitudeDeg(at('2026-11-03T12:00:00Z'))).toBeLessThan(-3.5);
    expect(subsolarLongitudeDeg(at('2026-02-11T12:00:00Z'))).toBeGreaterThan(3);
  });

  it('leans the north pole toward the Sun in June and away in December', () => {
    const june = earthPole(at('2026-06-21T08:24:00Z'));
    const december = earthPole(at('2026-12-21T20:50:00Z'));
    const march = earthPole(at('2026-03-20T14:46:00Z'));
    expect(june[0]).toBeCloseTo(Math.sin((23.44 * Math.PI) / 180), 2);
    expect(december[0]).toBeCloseTo(-june[0], 2);
    expect(march[0]).toBeCloseTo(0, 1); // side-on at the equinox
    for (const pole of [june, december, march]) {
      expect(Math.hypot(...pole)).toBeCloseTo(1);
      expect(pole[1]).toBeCloseTo(Math.cos((23.44 * Math.PI) / 180));
    }
  });

  it('puts a full Moon on the far side of Earth from the Sun', () => {
    const [x, y, z] = moonDirection(at('2026-12-24T01:28:00Z'));
    expect(x).toBeLessThan(-0.99);
    expect(y).toBe(0);
    expect(Math.abs(z)).toBeLessThan(0.15);
  });
});
