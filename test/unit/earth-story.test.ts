// The words on the Earth page: where an event is at a moment, which ones get
// a superlative, the list order and the guided tour. All from recorded data.
import { describe, expect, it } from 'vitest';
import { buildEarthTour, type EarthTourFormat } from '../../src/shared/earth-tour.ts';
import {
  agoWords,
  daysBetween,
  earthSuperlativesOf,
  eventAt,
  eventTitle,
  findEarthSuperlatives,
  isHurricaneStrength,
  kindLabel,
  sortEvents,
} from '../../src/shared/earth.ts';
import type { EarthEvent, EarthPhoto } from '../../src/shared/types.ts';
import {
  formatArea,
  formatDistance,
  formatKm,
  formatWind,
  quantityText,
} from '../../src/shared/units.ts';
import { FIXTURE_NOW, fixtureEvents } from './fixtures.ts';

const data = fixtureEvents();
const NOW = Date.parse(FIXTURE_NOW);
const find = (title: string): EarthEvent => {
  const e = data.events.find((x) => eventTitle(x) === title);
  if (!e) throw new Error(`no event titled ${title}`);
  return e;
};
const bertrand = find('Tropical Cyclone Bertrand');

const PHOTO: EarthPhoto = {
  id: 'epic_1b_20261210214500',
  takenAt: '2026-12-10T21:40:12.000Z',
  centerLat: -26.6,
  centerLon: -149.1,
  distanceKm: 1_382_704,
  bytes: 6823,
};

const metric: EarthTourFormat = {
  area: (km2) => quantityText(formatArea(km2, 'metric')),
  wind: (kmh) => quantityText(formatWind(kmh, 'metric')),
  distance: (km) => quantityText(formatKm(km, 'metric')),
  farDistance: (km) => quantityText(formatDistance(km, 'metric')),
  day: (iso) => `day ${iso.slice(0, 10)}`,
  month: (iso) => `month ${iso.slice(0, 7)}`,
};

describe('eventAt', () => {
  it('says nothing before the event was first reported', () => {
    expect(eventAt(bertrand, Date.parse(bertrand.startedAt) - 1)).toBeNull();
  });

  it('moves a storm along its track and blends the wind between reports', () => {
    const [a, b] = bertrand.track;
    const halfway = (Date.parse(a!.at) + Date.parse(b!.at)) / 2;
    const at = eventAt(bertrand, halfway)!;
    expect(at.lon).toBeCloseTo((a!.lon + b!.lon) / 2, 1);
    expect(at.lat).toBeCloseTo(a!.lat, 1);
    // 74 km/h then 83 km/h, six hours apart
    expect(at.value).toBe(79);
  });

  it('holds the latest report from then on', () => {
    expect(eventAt(bertrand, NOW)).toEqual({ lat: bertrand.lat, lon: bertrand.lon, value: 232 });
  });

  it('keeps a volcano where it is', () => {
    const volcano = find('Krakatau Volcano, Indonesia');
    expect(eventAt(volcano, NOW)).toEqual({ lat: volcano.lat, lon: volcano.lon, value: null });
  });

  it('uses the first stored position when the track starts after the event did', () => {
    const iceberg = find('Iceberg A81');
    const first = iceberg.track[0]!;
    expect(Date.parse(first.at)).toBeGreaterThan(Date.parse(iceberg.startedAt));
    expect(eventAt(iceberg, Date.parse(iceberg.startedAt) + 1)).toEqual({
      lat: first.lat,
      lon: first.lon,
      value: first.value,
    });
  });
});

describe('superlatives', () => {
  const s = findEarthSuperlatives(data.events);

  it('picks the strongest storm and the largest iceberg and fire', () => {
    expect(s.strongestStorm?.id).toBe(bertrand.id);
    expect(eventTitle(s.largestIceberg!)).toBe('Iceberg A81');
    expect(eventTitle(s.largestFire!)).toBe('Wildfire, Perry, Mississippi');
    expect(earthSuperlativesOf(bertrand.id, s)).toEqual(['strongestStorm']);
    expect(earthSuperlativesOf(find('Tropical Cyclone Kaani').id, s)).toEqual([]);
  });

  it('gives no superlative to the only one of its kind', () => {
    const lone = findEarthSuperlatives(
      data.events.filter((e) => e.category !== 'storm' || e.id === bertrand.id),
    );
    expect(lone.strongestStorm).toBeNull();
    expect(lone.largestIceberg).not.toBeNull();
  });

  it('never ranks an event that has no measurement', () => {
    const unmeasured = data.events
      .filter((e) => e.category === 'iceberg')
      .map((e) => ({ ...e, areaKm2: null }));
    expect(findEarthSuperlatives(unmeasured).largestIceberg).toBeNull();
  });
});

describe('list order and labels', () => {
  it('sorts by kind, then biggest or strongest first', () => {
    const titles = sortEvents(data.events).map(eventTitle);
    expect(titles.slice(0, 3)).toEqual([
      'Tropical Cyclone Bertrand',
      'Tropical Cyclone Kaani',
      'Karangtang Volcano, Indonesia',
    ]);
    expect(titles.indexOf('Iceberg A81')).toBeLessThan(titles.indexOf('Iceberg D33B'));
    expect(titles.at(-1)).toMatch(/^(Wildfire|Planned burn), /);
  });

  it('marks only hurricane-strength storms', () => {
    expect(isHurricaneStrength(bertrand)).toBe(true);
    expect(isHurricaneStrength(find('Tropical Cyclone Kaani'))).toBe(false);
    expect(isHurricaneStrength(find('Iceberg A81'))).toBe(false);
  });

  it('names each kind, and says when a fire was planned', () => {
    expect(kindLabel(bertrand)).toBe('Severe storm');
    expect(kindLabel(find('Planned burn, Leslie, Kentucky'))).toBe('Planned burn');
    expect(kindLabel(find('Wildfire, Perry, Mississippi'))).toBe('Wildfire');
  });

  it('counts days, never fewer than one', () => {
    expect(daysBetween('2026-12-03T06:00:00.000Z', Date.parse('2026-12-12T00:00:00.000Z'))).toBe(9);
    expect(daysBetween('2026-12-12T06:00:00.000Z', Date.parse('2026-12-12T08:00:00.000Z'))).toBe(1);
  });

  it('describes age in hours under two days, where "yesterday" could be wrong', () => {
    expect(agoWords('2026-12-10T21:40:12.000Z', NOW)).toBe('about 34 hours ago');
    expect(agoWords('2026-12-12T07:50:00.000Z', NOW)).toBe('about 1 hour ago');
    expect(agoWords('2026-12-09T08:10:00.000Z', NOW)).toBe('3 days ago');
  });
});

describe('buildEarthTour', () => {
  const stops = buildEarthTour(data, PHOTO, metric, NOW);
  const stop = (id: string) => stops.find((s) => s.id === id)!;

  it('makes seven stops from the recorded week, ending with the handover', () => {
    expect(stops.map((s) => s.id)).toEqual([
      'overview',
      'storm',
      'volcano',
      'iceberg',
      'fire',
      'photo',
      'handoff',
    ]);
    expect(stops.at(-1)!.caption).toContain('Drag to turn the globe');
    for (const s of stops) expect(s.caption.length).toBeLessThan(260);
  });

  it('pairs each stop with a real figure and a comparison', () => {
    expect(stop('overview').caption).toContain('42 natural events');
    expect(stop('storm')).toMatchObject({
      label: 'Strongest storm right now',
      focusId: bertrand.id,
      view: 'globe',
    });
    expect(stop('storm').caption).toBe(
      'Tropical Cyclone Bertrand has winds of 232 km/h, which would make it a Category 4 hurricane. ' +
        'In 9 days it has travelled 2,340 km, about half the distance from New York to Los Angeles.',
    );
    expect(stop('iceberg').caption).toBe(
      'Iceberg A81 covers 2,400 km\u00b2, about the size of Luxembourg. ' +
        'It has been followed since month 2023-01 and has drifted 4,850 km in that time.',
    );
    expect(stop('volcano').caption).toContain('3 others are listed too');
  });

  it('is honest about the fires: how many were planned, and that the list is US only', () => {
    expect(stop('fire').label).toBe('Largest fire listed');
    expect(stop('fire').caption).toContain('18 of the 25 fires listed were lit on purpose');
    expect(stop('fire').caption).toContain('The fire list covers the United States only.');
  });

  it('switches to the photo for one stop and says how old and how far it is', () => {
    expect(stop('photo')).toMatchObject({ view: 'photo', focusId: null, timeMs: null });
    expect(stop('photo').caption).toContain('took it about 34 hours ago from 1.38 million km away');
    expect(stop('photo').caption).toContain('3.6 times as far as the Moon');
    expect(stop('handoff').view).toBe('globe');
  });

  it('uses the visitor\u2019s units', () => {
    const imperial = buildEarthTour(
      data,
      PHOTO,
      {
        ...metric,
        wind: (kmh) => quantityText(formatWind(kmh, 'imperial')),
        area: (km2) => quantityText(formatArea(km2, 'imperial')),
      },
      NOW,
    );
    expect(imperial.find((s) => s.id === 'storm')!.caption).toContain('144 mph');
    expect(imperial.find((s) => s.id === 'iceberg')!.caption).toContain('927 sq mi');
  });

  it('leaves out what the data does not have', () => {
    const quiet = {
      ...data,
      events: data.events.filter((e) => e.category === 'volcano').slice(0, 1),
    };
    const short = buildEarthTour(quiet, null, metric, NOW);
    // Still 4 stops: the timeline makes up the numbers.
    expect(short.map((s) => s.id)).toEqual(['overview', 'volcano', 'timeline', 'handoff']);
    expect(short[0]!.caption).toContain('1 natural event ');
    expect(short[1]!.label).toBe('Volcano');
    expect(short[1]!.caption).not.toContain('listed too');
    expect(short[2]!.timeMs).toBe(Date.parse(data.windowStart));
    expect(short[3]!.caption).not.toContain('photo');
    // Two volcanoes, no photo: the second is the newest event not yet shown.
    const two = {
      ...data,
      events: data.events.filter((e) => e.category === 'volcano').slice(0, 2),
    };
    const stops = buildEarthTour(two, null, metric, NOW);
    expect(stops.map((s) => s.id)).toEqual(['overview', 'volcano', 'newest', 'handoff']);
    expect(stops[2]!.focusId).not.toBe(stops[1]!.focusId);
    expect(buildEarthTour({ ...data, events: [] }, null, metric, NOW)).toEqual([]);
  });
});
