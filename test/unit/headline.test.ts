import { describe, expect, it } from 'vitest';
import { asteroidHeadline, formatLd, isCertainMiss } from '../../src/shared/headline.ts';
import type { AsteroidsData, Flyby } from '../../src/shared/types.ts';
import { fixtureAsteroids, WINDOW } from './fixtures.ts';

const week = fixtureAsteroids();
const flyby = (over: Partial<Flyby>): Flyby => ({ ...week.flybys[0]!, ...over });
const data = (flybys: Flyby[]): AsteroidsData => ({ ...WINDOW, flybys });

describe('asteroidHeadline', () => {
  it('describes the recorded week', () => {
    expect(asteroidHeadline(week)).toBe(
      "73 asteroids pass Earth this week. The closest, 2026 XT4, passes 0.6 Moon distances away, inside the Moon's orbit. None will hit.",
    );
  });

  it('says "misses by" when the closest is beyond the Moon', () => {
    const text = asteroidHeadline(
      data([
        flyby({ name: 'A', missLd: 4.56, missKm: 1_752_000, missMinKm: 1_751_000 }),
        flyby({ name: 'B', missLd: 30, missKm: 11_532_000, missMinKm: 11_000_000 }),
      ]),
    );
    expect(text).toBe(
      '2 asteroids pass Earth this week. The closest, A, misses by 4.6 Moon distances. None will hit.',
    );
  });

  it('handles one and none', () => {
    expect(
      asteroidHeadline(
        data([flyby({ name: 'A', missLd: 12.4, missKm: 4_766_000, missMinKm: 4_700_000 })]),
      ),
    ).toBe(
      '1 asteroid passes Earth this week. It, A, misses by 12 Moon distances. It will not hit.',
    );
    expect(asteroidHeadline(data([]))).toBe(
      'No known asteroids pass near Earth in the next 7 days.',
    );
  });

  it('does not promise a miss when the uncertainty reaches Earth', () => {
    const text = asteroidHeadline(
      data([flyby({ name: 'A', missLd: 0.05, missKm: 19_220, missMinKm: 5_000 })]),
    );
    expect(text).not.toMatch(/will hit|not hit/);
    expect(isCertainMiss(flyby({ missMinKm: 5_000 }))).toBe(false);
    expect(isCertainMiss(flyby({ missMinKm: 20_000 }))).toBe(true);
  });

  it('never uses alarming words', () => {
    expect(asteroidHeadline(week)).not.toMatch(/danger|threat|doom|killer|terrif|warning|!/i);
  });
});

describe('formatLd', () => {
  it('uses one decimal under 10 and none above', () => {
    expect(formatLd(0.5932)).toBe('0.6');
    expect(formatLd(4.557)).toBe('4.6');
    expect(formatLd(9.96)).toBe('10');
    expect(formatLd(9.94)).toBe('9.9');
    expect(formatLd(28.69)).toBe('29');
    expect(formatLd(164.7)).toBe('165');
  });

  it('never reads 0.0 for a very close pass', () => {
    expect(formatLd(0.026)).toBe('0.026');
    expect(formatLd(0.0507)).toBe('0.051');
    expect(formatLd(0.0999)).toBe('0.1');
    expect(formatLd(0.1)).toBe('0.1');
    expect(formatLd(0)).toBe('0.0');
    expect(
      asteroidHeadline(
        data([flyby({ name: 'A', missLd: 0.039, missKm: 15_000, missMinKm: 14_900 })]),
      ),
    ).toBe(
      "1 asteroid passes Earth this week. It, A, passes 0.039 Moon distances away, inside the Moon's orbit. It will not hit.",
    );
  });
});
