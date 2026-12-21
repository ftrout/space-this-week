// Pure helpers from the frontend that do not need a browser.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sortFlybys } from '../../src/web/asteroids/list.ts';
import {
  decodeRings,
  landOnMap,
  splitAtMapEdge,
  type Ring,
  type Topology,
} from '../../src/web/lib/topo.ts';
import { relativeTime, zonedClock } from '../../src/web/lib/time.ts';
import { fixtureAsteroids } from './fixtures.ts';

describe('browser bundle', () => {
  it('imports the zod-backed types module for types only', () => {
    // A value import from shared/types.ts pulls zod (about 25 KB gzipped) into the page.
    const root = new URL('../../src/web/', import.meta.url);
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) =>
      f.endsWith('.ts'),
    );
    expect(files.length).toBeGreaterThan(20);
    const offenders = files.filter((file) =>
      /^import (?!type )[^;]*shared\/types\.ts';/m.test(readFileSync(new URL(file, root), 'utf8')),
    );
    expect(offenders).toEqual([]);
  });

  it('keeps colours in tokens.css and styles out of the HTML', () => {
    const root = new URL('../../src/web/', import.meta.url);
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' });
    const read = (file: string): string => readFileSync(new URL(file, root), 'utf8');
    const colours = files
      .filter((f) => f.endsWith('.css') && !f.endsWith('tokens.css'))
      .filter((f) => /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(read(f)));
    expect(colours).toEqual([]);
    const inline = files.filter((f) => f.endsWith('.html') && /\sstyle="/.test(read(f)));
    expect(inline).toEqual([]);
  });
});

describe('decodeRings', () => {
  // Two arcs sharing end points: a unit square split along its diagonal.
  const topology: Topology = {
    transform: { scale: [0.5, 0.5], translate: [-10, 20] },
    arcs: [
      [
        [0, 0],
        [2, 0],
        [0, 2],
      ],
      [
        [0, 0],
        [0, 2],
        [2, 0],
      ],
    ],
    objects: {
      land: {
        geometries: [
          { type: 'Polygon', arcs: [[0, -2]] },
          { type: 'MultiPolygon', arcs: [[[1]], [[0]]] },
          { type: 'LineString', arcs: [0] },
        ],
      },
    },
  };

  it('undoes the delta encoding and applies the transform', () => {
    const rings = decodeRings(topology, 'land');
    expect(rings[2]).toEqual([
      [-10, 20],
      [-9, 20],
      [-9, 21],
    ]);
  });

  it('joins arcs into a ring, reversing negative indexes and dropping the shared point', () => {
    const [square] = decodeRings(topology, 'land');
    expect(square).toEqual([
      [-10, 20],
      [-9, 20],
      [-9, 21],
      [-10, 21],
      [-10, 20],
    ]);
  });

  it('reads polygons and multi-polygons and ignores other shapes', () => {
    expect(decodeRings(topology, 'land')).toHaveLength(3);
    expect(decodeRings(topology, 'missing')).toEqual([]);
  });
});

describe('splitAtMapEdge', () => {
  it('leaves a ring that stays on one side of the map alone', () => {
    const ring: Ring = [
      [10, 0],
      [20, 0],
      [20, 10],
      [10, 0],
    ];
    expect(splitAtMapEdge(ring)).toEqual([ring]);
  });

  it('cuts a ring that straddles 180 degrees into its two halves', () => {
    // An island drawn across the edge of the map: east half, then west half.
    const ring: Ring = [
      [178, -16],
      [180, -16],
      [-180, -17],
      [-178, -17],
      [-180, -18],
      [180, -18],
      [178, -18],
    ];
    const pieces = splitAtMapEdge(ring);
    expect(pieces).toHaveLength(2);
    for (const piece of pieces) {
      const lons = piece.map(([lon]) => lon);
      expect(Math.max(...lons) - Math.min(...lons)).toBeLessThan(10);
    }
    expect(pieces.flat()).toHaveLength(ring.length);
  });
});

describe('relativeTime', () => {
  const now = Date.parse('2026-12-12T20:00:00Z');
  const hours = (h: number): number => now + h * 3_600_000;
  it('switches from hours to days at 36 hours, the same way both ways', () => {
    expect(relativeTime(hours(-35), now)).toBe('35 hours ago');
    expect(relativeTime(hours(-36), now)).toBe('2 days ago');
    expect(relativeTime(hours(36), now)).toBe('in 2 days');
    expect(relativeTime(hours(-80), now)).toBe('3 days ago');
  });
});

describe('zonedClock', () => {
  const now = Date.parse('2026-12-12T20:00:00Z'); // Saturday afternoon in New York
  it('names days by the calendar of the place, not of the device', () => {
    const newYork = zonedClock('America/New_York');
    expect(newYork.dayWord(Date.parse('2026-12-13T03:00:00Z'), now)).toBe('today');
    expect(newYork.dayWord(Date.parse('2026-12-13T15:00:00Z'), now)).toBe('tomorrow');
    expect(newYork.dayWord(Date.parse('2026-12-14T15:00:00Z'), now)).toBe('Monday');
    // Already Sunday morning in Auckland.
    const auckland = zonedClock('Pacific/Auckland');
    expect(auckland.dayWord(Date.parse('2026-12-13T09:00:00Z'), now)).toBe('today');
    expect(auckland.dayWord(Date.parse('2026-12-13T12:00:00Z'), now)).toBe('tomorrow');
  });
});

describe('landOnMap', () => {
  it('closes land that goes right round the south pole along the bottom of the map', () => {
    // A coast all the way round, as Antarctica is stored: west to east.
    const ring: Ring = [
      [-180, -70],
      [-90, -72],
      [0, -69],
      [90, -66],
      [178, -71],
    ];
    expect(landOnMap(ring)).toEqual([[...ring, [180, -71], [180, -90], [-180, -90], [-180, -70]]]);
  });

  it('treats other land as splitAtMapEdge does', () => {
    const island: Ring = [
      [178, -16],
      [-178, -17],
      [178, -18],
    ];
    expect(landOnMap(island)).toEqual(splitAtMapEdge(island));
  });
});

describe('sortFlybys', () => {
  const { flybys } = fixtureAsteroids();

  it('does not reorder the list it was given', () => {
    const before = flybys.map((f) => f.id);
    sortFlybys(flybys, 'speed');
    expect(flybys.map((f) => f.id)).toEqual(before);
  });

  it('sorts soonest and closest first', () => {
    const byTime = sortFlybys(flybys, 'time');
    expect(byTime.map((f) => f.approachAt)).toEqual(flybys.map((f) => f.approachAt).sort());
    const byDistance = sortFlybys(flybys, 'distance');
    expect(byDistance[0]?.name).toBe('2026 XT4');
    expect(byDistance.at(-1)!.missKm).toBe(Math.max(...flybys.map((f) => f.missKm)));
  });

  it('sorts biggest and fastest first', () => {
    const bySpeed = sortFlybys(flybys, 'speed');
    expect(bySpeed[0]!.speedKms).toBe(Math.max(...flybys.map((f) => f.speedKms)));
    const bySize = sortFlybys(flybys, 'size');
    const sizes = bySize.map((f) => (f.diameterMinM === null || f.diameterMaxM === null ? -1 : 1));
    // Anything with no size estimate goes to the end.
    expect(sizes.join('')).toMatch(/^1*(-1)*$/);
    expect(bySize).toHaveLength(flybys.length);
  });
});

describe('search engine addresses', () => {
  // www.spacethisweek.live and the workers.dev address serve the same pages, so every page names
  // the bare domain as its canonical address. Without it, Google picks one copy itself and reports
  // the others as "Duplicate without user-selected canonical".
  const root = new URL('../../src/web/', import.meta.url);
  const read = (file: string): string => readFileSync(new URL(file, root), 'utf8');
  const pages: Record<string, string> = {
    'index.html': '/',
    'asteroids/index.html': '/asteroids',
    'earth/index.html': '/earth',
    'space-weather/index.html': '/space-weather',
    'apod/index.html': '/apod',
    'iss/index.html': '/iss',
  };

  it('lists every page, and only pages, here', () => {
    const entries = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .map((file) => file.replaceAll('\\', '/'))
      .filter((file) => file.endsWith('index.html'));
    expect(entries.sort()).toEqual(Object.keys(pages).sort());
  });

  it('gives each page its bare-domain address, with no trailing slash', () => {
    for (const [file, path] of Object.entries(pages)) {
      const canonical = /<link rel="canonical" href="([^"]+)"/.exec(read(file))?.[1];
      expect(canonical, file).toBe(`https://spacethisweek.live${path}`);
    }
  });

  it('puts the same addresses in the sitemap that robots.txt names', () => {
    const sitemap = read('public/sitemap.xml');
    const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    const expected = Object.values(pages).map((path) => `https://spacethisweek.live${path}`);
    expect(listed).toEqual(expected);
    const robots = read('public/robots.txt');
    expect(robots).toContain('Sitemap: https://spacethisweek.live/sitemap.xml');
  });
});
