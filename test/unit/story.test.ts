import { describe, expect, it } from 'vitest';
import { EARTH_RADIUS_KM, LUNAR_DISTANCE_KM } from '../../src/shared/constants.ts';
import { GLOSSARY } from '../../src/shared/glossary.ts';
import {
  findSuperlatives,
  superlativesOf,
  typicalDiameterM,
} from '../../src/shared/superlatives.ts';
import { buildAsteroidTour, type TourFormat } from '../../src/shared/tour.ts';
import {
  distanceKm,
  EARTH_SCENE_RADIUS,
  flybyFrame,
  logRadius,
  pathPoints,
  scenePosition,
} from '../../src/shared/trajectory.ts';
import type { Flyby } from '../../src/shared/types.ts';
import { formatDistance, formatSize, formatSpeed, quantityText } from '../../src/shared/units.ts';
import { fixtureAsteroids, WINDOW } from './fixtures.ts';

const week = fixtureAsteroids();
const byId = (id: string): Flyby => week.flybys.find((f) => f.id === id)!;
const fmt: TourFormat = {
  distance: (km) => quantityText(formatDistance(km, 'metric')),
  size: (a, b) => quantityText(formatSize(a, b, 'metric')),
  speed: (v) => quantityText(formatSpeed(v, 'metric')),
  weekday: (iso) => new Date(iso).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }),
};
const ALARMIST = /danger|threat|doom|killer|terrif|catastroph|devastat|warning|!/i;
const dot = (a: readonly number[], b: readonly number[]) =>
  a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const len = (a: readonly number[]) => Math.hypot(a[0]!, a[1]!, a[2]!);

describe('superlatives', () => {
  const s = findSuperlatives(week.flybys);

  it('finds the closest, largest and fastest of the recorded week', () => {
    expect(s.closest?.id).toBe('2026 XT4');
    expect(s.largest?.id).toBe('88213');
    expect(s.fastest?.speedKms).toBe(Math.max(...week.flybys.map((f) => f.speedKms)));
    expect(superlativesOf('2026 XT4', s)).toEqual(['closest']);
    expect(superlativesOf('2010 VQ', s)).toEqual([]);
  });

  it('handles an empty week and unknown sizes', () => {
    expect(findSuperlatives([])).toEqual({ closest: null, largest: null, fastest: null });
    const unknown = { ...week.flybys[0]!, diameterMinM: null, diameterMaxM: null };
    expect(typicalDiameterM(unknown)).toBeNull();
    expect(findSuperlatives([unknown]).largest).toBeNull();
  });
});

describe('trajectory', () => {
  it('puts the rings two units apart and Earth at its log-scale radius', () => {
    expect(logRadius(LUNAR_DISTANCE_KM)).toBeCloseTo(4.6, 9);
    expect(logRadius(10 * LUNAR_DISTANCE_KM)).toBeCloseTo(6.6, 9);
    expect(logRadius(100 * LUNAR_DISTANCE_KM)).toBeCloseTo(8.6, 9);
    expect(EARTH_SCENE_RADIUS).toBeCloseTo(1.04, 2);
    expect(logRadius(10)).toBe(logRadius(EARTH_RADIUS_KM)); // never inside the Earth
  });

  it('gives each asteroid a stable frame of two unit vectors at right angles', () => {
    for (const f of week.flybys) {
      const { miss, travel } = flybyFrame(f.id);
      expect(len(miss)).toBeCloseTo(1, 9);
      expect(len(travel)).toBeCloseTo(1, 9);
      expect(dot(miss, travel)).toBeCloseTo(0, 9);
      expect(Math.abs(miss[1])).toBeLessThanOrEqual(Math.sin((30 * Math.PI) / 180) + 1e-9);
      expect(flybyFrame(f.id)).toEqual({ miss, travel });
    }
    expect(flybyFrame('2026 XT4')).not.toEqual(flybyFrame('2026 XT5'));
  });

  it('is at the miss distance at closest approach and farther at any other time', () => {
    const f = byId('2026 XT4');
    const tca = Date.parse(f.approachAt);
    expect(distanceKm(f, tca)).toBe(f.missKm);
    expect(len(scenePosition(f, tca))).toBeCloseTo(logRadius(f.missKm), 9);
    // One hour later it has moved speed x 3600 km along a straight line.
    expect(distanceKm(f, tca + 3_600_000)).toBeCloseTo(Math.hypot(f.missKm, f.speedKms * 3600), 3);
    expect(distanceKm(f, tca - 86_400_000)).toBeCloseTo(distanceKm(f, tca + 86_400_000), 3);
  });

  it('samples a path that passes through the closest point', () => {
    const f = byId('2026 XT4');
    const points = pathPoints(f, 5, 41);
    expect(points).toHaveLength(41);
    const radii = points.map(len);
    expect(Math.min(...radii)).toBeCloseTo(logRadius(f.missKm), 9);
    expect(radii.indexOf(Math.min(...radii))).toBe(20);
    expect(radii[0]).toBeGreaterThan(radii[20]!);
  });
});

describe('buildAsteroidTour', () => {
  const stops = buildAsteroidTour(week, fmt);

  it('makes 4 to 7 stops with unique ids, ending in a handoff', () => {
    expect(stops.length).toBeGreaterThanOrEqual(4);
    expect(stops.length).toBeLessThanOrEqual(7);
    expect(new Set(stops.map((s) => s.id)).size).toBe(stops.length);
    expect(stops[0]?.id).toBe('overview');
    expect(stops.at(-1)?.id).toBe('handoff');
  });

  it('words a very close pass without "0.0" or "1 Earths"', () => {
    const close = { ...byId('2026 XT4'), missLd: 0.026, missKm: 10_000, missMinKm: 9_900 };
    const tour = buildAsteroidTour(
      { ...week, flybys: week.flybys.map((f) => (f.id === close.id ? close : f)) },
      fmt,
    );
    expect(tour.find((s) => s.id === 'closest')!.caption).toMatch(
      /^2026 XT4 comes closest: 0\.026 Moon distances \(.+\) on \w+\. That is inside the Moon\u2019s orbit, and still about one Earth\u2019s width away\.$/,
    );
  });

  it('pairs real data with each caption', () => {
    const get = (id: string) => stops.find((s) => s.id === id)!;
    expect(get('overview').caption).toBe(
      '73 asteroids pass Earth in the next 7 days. Every one of them misses. The rings mark 1, 10 and 100 Moon distances.',
    );
    expect(get('closest').caption).toBe(
      '2026 XT4 comes closest: 0.6 Moon distances (226,000 km) on Monday. That is inside the Moon\u2019s orbit, and still about 18 Earths away, side by side.',
    );
    expect(get('closest').focusId).toBe('2026 XT4');
    expect(get('closest').timeMs).toBe(Date.parse(byId('2026 XT4').approachAt));
    expect(get('largest').caption).toMatch(
      /^88213 \(2001 AF2\) is the biggest visitor, 912 m across: about the size of the Burj Khalifa\. It stays \d+ Moon distances away, about \d+ years nonstop by airliner\.$/,
    );
    expect(get('fastest').caption).toMatch(
      /is the fastest, at [\d.]+ km\/s relative to Earth\. That pace would take you from New York to London in \d+ minutes\.$/,
    );
    expect(get('hazardous').caption).toMatch(
      /^6 of them carry the label \u201cpotentially hazardous\u201d\. It describes size and orbit, not this week: the nearest, .+, stays \d+ Moon distances away\.$/,
    );
    expect(get('new').caption).toMatch(/^21 of these 73 were first found in 2026\./);
  });

  it('stays calm', () => {
    for (const s of stops) expect(s.caption, s.id).not.toMatch(ALARMIST);
  });

  it('adapts to small and empty weeks', () => {
    expect(buildAsteroidTour({ ...WINDOW, flybys: [] }, fmt)).toEqual([]);

    const one = buildAsteroidTour({ ...WINDOW, flybys: [byId('2010 VQ')] }, fmt);
    expect(one.map((s) => s.id)).toEqual(['overview', 'closest', 'hazardous', 'handoff']);
    expect(one[0]?.caption).toMatch(/^1 asteroid passes Earth in the next 7 days\. It misses\./);
    expect(one[1]?.caption).toMatch(/times around the Earth\.$/);
    expect(one[2]?.caption).toMatch(/^None of this week/);

    // A week of one flyby that is on the hazardous list: "it", not "one of them".
    const lone = buildAsteroidTour(
      { ...WINDOW, flybys: [{ ...byId('2010 VQ'), hazardous: true }] },
      fmt,
    );
    expect(lone.find((s) => s.id === 'hazardous')?.caption).toMatch(
      /^It carries the label \u201cpotentially hazardous\u201d\. .* it stays /,
    );
  });

  it('does not promise a miss it cannot back up', () => {
    const risky = { ...byId('2026 XT4'), missMinKm: 4000 };
    const tour = buildAsteroidTour({ ...WINDOW, flybys: [risky] }, fmt);
    expect(tour[0]?.caption).not.toMatch(/miss/);
  });
});

describe('glossary', () => {
  it('explains each term briefly, calmly, with a source', () => {
    for (const [key, entry] of Object.entries(GLOSSARY)) {
      expect(entry.source, key).toMatch(/^https:\/\//);
      expect(entry.body.split(/(?<=[.?])\s+/).length, key).toBeLessThanOrEqual(3);
      expect(entry.body, key).not.toMatch(ALARMIST);
    }
  });
});
