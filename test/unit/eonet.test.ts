import { describe, expect, it } from 'vitest';
import {
  countByCategory,
  earthHeadline,
  eventTitle,
  firesAreUsOnly,
} from '../../src/shared/earth.ts';
import { EarthEventsDataSchema } from '../../src/shared/types.ts';
import { normalizeEonet, parseTitle } from '../../src/worker/sources/eonet.ts';
import { UpstreamShapeError } from '../../src/worker/sources/errors.ts';
import { fixtureEvents, fixtureJson, EVENT_WINDOW } from './fixtures.ts';

interface RawEvent {
  id: string;
  title: string;
  closed: string | null;
  categories: { id: string; title: string }[];
  sources: { id: string; url: string }[];
  geometry: Record<string, unknown>[];
}
const raw = () => fixtureJson<{ title: string; events: RawEvent[] }>('eonet/events-open-30d.json');

describe('normalizeEonet', () => {
  const data = fixtureEvents();
  const byTitle = (text: string) => data.events.find((e) => e.title.includes(text))!;

  it('keeps every open event in the four categories we show', () => {
    expect(data.events).toHaveLength(42);
    expect(countByCategory(data.events)).toEqual({
      storm: 2,
      volcano: 4,
      iceberg: 11,
      wildfire: 25,
    });
    expect(EarthEventsDataSchema.safeParse(data).success).toBe(true);
    expect(data.windowStart).toBe(EVENT_WINDOW.windowStart);
  });

  it('sorts by latest report, newest first', () => {
    const times = data.events.map((e) => e.updatedAt);
    expect(times).toEqual([...times].sort().reverse());
    expect(data.events[0]!.title).toBe('Tropical Cyclone Bertrand');
  });

  it('reads a storm: wind in km/h, peak, track and distance travelled', () => {
    const storm = byTitle('Bertrand');
    expect(storm).toMatchObject({
      category: 'storm',
      name: 'Bertrand',
      place: null,
      planned: false,
      startedAt: '2026-12-03T06:00:00.000Z',
      updatedAt: '2026-12-12T00:00:00.000Z',
      areaKm2: null,
      reportedBy: { name: 'Joint Typhoon Warning Center' },
    });
    // 125 knots x 1.852
    expect(storm.windKmh).toBe(232);
    expect(storm.peakWindKmh).toBeGreaterThanOrEqual(232);
    expect(storm.track).toHaveLength(36);
    expect(storm.track.at(-1)).toMatchObject({ lat: storm.lat, lon: storm.lon, value: 232 });
    expect(storm.travelledKm).toBeGreaterThan(500);
  });

  it('reads a fire: area in km\u00b2, place, and whether it was planned', () => {
    const burn = byTitle('CEDAR SMACKOUT');
    expect(burn).toMatchObject({
      category: 'wildfire',
      planned: true,
      place: 'Pend Oreille, Washington',
      windKmh: null,
      track: [],
      travelledKm: null,
    });
    // 1,088 acres
    expect(burn.areaKm2).toBe(4.4);
    expect(eventTitle(burn)).toBe('Planned burn, Pend Oreille, Washington');

    const wild = byTitle('Wildfire Dugger');
    expect(wild).toMatchObject({ planned: false, name: 'Dugger', place: 'Cleburne, Alabama' });
    expect(eventTitle(wild)).toBe('Wildfire, Cleburne, Alabama');
    expect(data.events.filter((e) => e.planned)).toHaveLength(18);
  });

  it('turns HTML entities in titles back into plain characters', () => {
    // Recorded as "Holly Springs 119-1 &amp; 84-2 RX"
    expect(byTitle('Holly Springs').name).toContain('119-1 & 84-2');
    expect(JSON.stringify(data)).not.toContain('&amp;');
  });

  it('reads a volcano and an iceberg', () => {
    expect(byTitle('Krakatau')).toMatchObject({
      category: 'volcano',
      name: 'Krakatau',
      place: 'Indonesia',
      areaKm2: null,
      track: [],
      reportedBy: { name: 'Smithsonian Global Volcanism Program' },
    });
    const berg = byTitle('Iceberg A81');
    expect(berg).toMatchObject({
      category: 'iceberg',
      name: 'A81',
      startedAt: '2023-01-27T00:00:00.000Z',
    });
    // 700 square nautical miles
    expect(berg.areaKm2).toBe(2401);
    // Only the recent positions are kept, but the distance covers the whole path.
    expect(berg.track).toHaveLength(8);
    expect(berg.travelledKm).toBeGreaterThan(100);
  });

  it('writes a calm, countable headline', () => {
    expect(firesAreUsOnly(data.events)).toBe(true);
    expect(earthHeadline(data)).toBe(
      'NASA is tracking 42 natural events on Earth right now: 2 severe storms, 4 active volcanoes, 11 large icebergs and 25 fires in the US.',
    );
    const one = { ...data, events: data.events.filter((e) => e.title.includes('Bertrand')) };
    expect(earthHeadline(one)).toBe(
      'NASA is tracking 1 natural event on Earth right now: 1 severe storm.',
    );
    expect(earthHeadline({ ...data, events: [] })).toBe(
      'NASA is not tracking any storms, volcanoes, icebergs or fires right now.',
    );
  });

  it('skips closed events and categories we do not show, without calling them bad', () => {
    const body = raw();
    body.events[0]!.closed = '2026-12-11T00:00:00Z';
    body.events[1]!.categories = [{ id: 'dustHaze', title: 'Dust and Haze' }];
    expect(normalizeEonet(body, EVENT_WINDOW).events).toHaveLength(40);
  });

  it('ignores geometry that is not a point, and drops an event left with none', () => {
    const body = raw();
    const storm = body.events.find((e) => e.title.includes('Bertrand'))!;
    storm.geometry.push({ type: 'Polygon', date: '2026-12-12T06:00:00Z', coordinates: [[[0, 0]]] });
    body.events.find((e) => e.title.includes('Krakatau'))!.geometry = [
      { type: 'Polygon', date: '2026-12-01T00:00:00Z', coordinates: [[[0, 0]]] },
    ];
    const out = normalizeEonet(body, EVENT_WINDOW);
    expect(out.events).toHaveLength(41);
    expect(out.events.find((e) => e.name === 'Bertrand')!.track).toHaveLength(36);
  });

  it('leaves a magnitude out when its unit is one we do not know', () => {
    const body = raw();
    const fire = body.events.find((e) => e.title.includes('CEDAR SMACKOUT'))!;
    fire.geometry[0]!['magnitudeUnit'] = 'hectares';
    const out = normalizeEonet(body, EVENT_WINDOW);
    expect(out.events.find((e) => e.id === fire.id)!.areaKm2).toBeNull();
  });

  it.each<[string, unknown]>([
    ['an error page', '<html>503</html>'],
    ['a different shape', { results: [] }],
    ['an empty list', { title: 'EONET Events', events: [] }],
    [
      'only categories we do not show',
      { title: 'EONET Events', events: [{ ...raw().events[0], categories: [{ id: 'floods' }] }] },
    ],
  ])('rejects %s', (_label, body) => {
    expect(() => normalizeEonet(body, EVENT_WINDOW)).toThrow(UpstreamShapeError);
  });

  it('rejects the response when many events are unreadable, tolerates a few', () => {
    const few = raw();
    few.events[0]!.geometry[0]!['coordinates'] = [500, 0];
    few.events[1]!.id = '';
    expect(normalizeEonet(few, EVENT_WINDOW).events).toHaveLength(40);

    const many = raw();
    for (const e of many.events.slice(0, 6)) e.sources = [];
    expect(() => normalizeEonet(many, EVENT_WINDOW)).toThrow(/6 of 42 events were unreadable/);
  });
});

describe('parseTitle', () => {
  it('handles the title styles EONET uses', () => {
    expect(
      parseTitle('Prescribed Fire BRR FY 27 Butterfly RX, Brazoria, Texas', 'wildfire'),
    ).toEqual({
      name: 'BRR FY 27 Butterfly RX',
      place: 'Brazoria, Texas',
      planned: true,
    });
    expect(parseTitle('Something Odd', 'wildfire')).toEqual({
      name: 'Something Odd',
      place: null,
      planned: false,
    });
    expect(parseTitle('Super Typhoon Nando', 'storm').name).toBe('Nando');
    expect(parseTitle('Hurricane Erin', 'storm').name).toBe('Erin');
    expect(parseTitle('Yasur Volcano, Vanuatu', 'volcano')).toMatchObject({
      name: 'Yasur',
      place: 'Vanuatu',
    });
    expect(parseTitle('Iceberg D33A', 'iceberg').name).toBe('D33A');
    expect(parseTitle('Sea ice in the Arctic', 'iceberg').name).toBe('Sea ice in the Arctic');
  });
});
