import { describe, expect, it } from 'vitest';
import {
  earthPole,
  moonDirection,
  moonElongationDeg,
  subsolarLongitudeDeg,
  sunLongitudeDeg,
} from '../../src/shared/sky.ts';

const at = (iso: string): number => Date.parse(iso);
/** Smallest difference between two angles, degrees. */
const apart = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);

// Checked against the published 2026 equinox, solstice and Moon-phase times.
// The formulas are mean-motion approximations, so a few degrees of slack.
describe('sky', () => {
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

  it('puts noon where the Sun is overhead', () => {
    expect(subsolarLongitudeDeg(at('2026-12-12T12:00:00Z'))).toBeCloseTo(0);
    expect(subsolarLongitudeDeg(at('2026-12-12T18:00:00Z'))).toBeCloseTo(-90); // Americas
    expect(subsolarLongitudeDeg(at('2026-12-12T06:00:00Z'))).toBeCloseTo(90); // Asia
    expect(subsolarLongitudeDeg(at('2026-12-12T00:00:00Z'))).toBeCloseTo(-180);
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
