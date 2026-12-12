import { describe, expect, it } from 'vitest';
import { AsteroidsDataSchema } from '../../src/shared/types.ts';
import {
  diameterFromH,
  displayName,
  jdTdbToIsoUtc,
  normalizeCad,
  parseTimeSigmaMinutes,
  UpstreamShapeError,
} from '../../src/worker/sources/cad.ts';
import { fixtureAsteroids, fixtureJson, WINDOW } from './fixtures.ts';

interface RawCad {
  signature: { source: string; version: string };
  count: number;
  fields: string[];
  data: (string | null)[][];
}
const all = () => fixtureJson<RawCad>('cad/window.json');
const pha = () => fixtureJson<RawCad>('cad/window-pha.json');
const normalize = (allRaw: unknown, phaRaw: unknown = pha()) =>
  normalizeCad({ all: allRaw, hazardous: phaRaw, sentry: null, ...WINDOW });

describe('normalizeCad on the recorded week', () => {
  const data = fixtureAsteroids();
  const byId = new Map(data.flybys.map((f) => [f.id, f]));

  it('keeps every row and matches the shared schema', () => {
    expect(data.flybys).toHaveLength(73);
    expect(() => AsteroidsDataSchema.parse(data)).not.toThrow();
  });

  it('sorts by time of closest approach', () => {
    const times = data.flybys.map((f) => f.approachAt);
    expect(times).toEqual([...times].sort());
    expect(times[0]! >= WINDOW.windowStart && times.at(-1)! < WINDOW.windowEnd).toBe(true);
  });

  it("gets the closest flyby right: 2026 XT4, inside the Moon's orbit", () => {
    const closest = data.flybys.reduce((a, b) => (a.missKm < b.missKm ? a : b));
    expect(closest.id).toBe('2026 XT4');
    expect(closest.name).toBe('2026 XT4');
    expect(closest.missLd).toBeCloseTo(0.59, 2);
    expect(closest.missKm).toBeGreaterThan(220_000);
    expect(closest.missKm).toBeLessThan(230_000);
    expect(closest.missMinKm).toBeLessThanOrEqual(closest.missKm);
    expect(closest.missMaxKm).toBeGreaterThanOrEqual(closest.missKm);
    // JPL lists 2026-Dec-14 01:02 TDB, which is 01:00:51 UTC.
    expect(closest.approachAt.slice(0, 16)).toBe('2026-12-14T01:00');
    expect(closest.timeUncertaintyMin).toBe(8);
    expect(closest.jplUrl).toBe(
      'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=2026%20XT4',
    );
  });

  it('flags exactly the six objects from the hazardous-only query', () => {
    const flagged = data.flybys.filter((f) => f.hazardous).map((f) => f.id);
    expect(flagged.sort()).toEqual(
      ['2002 QQ40', '2004 LY5', '2010 XB24', '2018 LG16', '2022 UE28', '481457'].sort(),
    );
  });

  it('marks Sentry watch-list objects from the Sentry set', () => {
    expect(byId.get('2026 XT4')?.sentry).toBe(true);
    expect(byId.get('2010 VQ')?.sentry).toBe(false);
    expect(data.flybys.filter((f) => f.sentry)).toHaveLength(7);
  });

  it('uses a measured diameter when JPL has one, an estimate otherwise', () => {
    const measured = byId.get('88213')!;
    expect(measured.name).toBe('88213 (2001 AF2)');
    expect(measured.diameterMeasured).toBe(true);
    expect(measured.diameterMinM).toBe(912);
    expect(measured.diameterMaxM).toBe(912);

    const estimated = byId.get('2026 XT4')!;
    expect(estimated.diameterMeasured).toBe(false);
    expect(estimated.diameterMinM!).toBeLessThan(estimated.diameterMaxM!);
    expect(data.flybys.filter((f) => f.diameterMeasured)).toHaveLength(1);
  });

  it('leaves the Sentry flag unknown when the list is unavailable', () => {
    expect(normalize(all()).flybys.every((f) => f.sentry === null)).toBe(true);
  });
});

describe('normalizeCad on bad input', () => {
  it.each([
    ['null', null],
    ['a string', 'Service Unavailable'],
    ['an HTML-ish error object', { message: 'upstream connect error' }],
    ['another JPL API', { ...all(), signature: { source: 'NASA/JPL Sentry Data API' } }],
    ['rows that are not arrays', { ...all(), data: [{ des: '2026 XT4' }] }],
  ])('rejects %s', (_label, raw) => {
    expect(() => normalize(raw)).toThrow(UpstreamShapeError);
  });

  it('rejects a count that disagrees with the rows', () => {
    expect(() => normalize({ ...all(), count: 5 })).toThrow(/count is 5/);
  });

  it('rejects an empty week rather than wiping good data', () => {
    const empty = { signature: all().signature, count: 0 };
    expect(() => normalize(empty)).toThrow(/empty list/);
  });

  it('rejects a malformed hazardous list', () => {
    expect(() => normalize(all(), { nope: true })).toThrow(UpstreamShapeError);
  });

  it('accepts a week with no hazardous objects (count 0, no data key)', () => {
    const none = { signature: pha().signature, count: 0 };
    expect(normalize(all(), none).flybys.some((f) => f.hazardous)).toBe(false);
  });

  it('drops a few unreadable rows but never stores them', () => {
    const raw = all();
    const dist = raw.fields.indexOf('dist');
    const jd = raw.fields.indexOf('jd');
    raw.data[0]![dist] = 'NaN';
    raw.data[1]![jd] = null;
    raw.data[2]![dist] = '-0.2';
    const out = normalize(raw);
    expect(out.flybys).toHaveLength(70);
    expect(out.flybys.every((f) => Number.isFinite(f.missKm) && f.missKm > 0)).toBe(true);
  });

  it('rejects the response when more than 10% of rows are unreadable', () => {
    const raw = all();
    const dist = raw.fields.indexOf('dist');
    for (const row of raw.data.slice(0, 10)) row[dist] = '';
    expect(() => normalize(raw)).toThrow(/10 of 73 rows/);
  });

  it('finds columns by name, not position', () => {
    const raw = all();
    const order = raw.fields.map((_, i) => i).reverse();
    const shuffled = {
      ...raw,
      fields: order.map((i) => raw.fields[i]),
      data: raw.data.map((row) => order.map((i) => row[i])),
    };
    expect(normalize(shuffled)).toEqual(normalize(all()));
  });

  it('survives a missing optional column', () => {
    const raw = all();
    const drop = raw.fields.indexOf('fullname');
    const without = {
      ...raw,
      fields: raw.fields.filter((_, i) => i !== drop),
      data: raw.data.map((row) => row.filter((_, i) => i !== drop)),
    };
    const out = normalize(without);
    expect(out.flybys).toHaveLength(73);
    expect(out.flybys.find((f) => f.id === '481457')?.name).toBe('481457');
  });
});

describe('helpers', () => {
  it('converts a TDB Julian date to UTC', () => {
    // J2000.0 is JD 2451545.0 TDB, i.e. noon minus today's 69.184 s offset.
    // (The real offset in 2000 was 64.184 s; we only convert current dates.)
    expect(jdTdbToIsoUtc(2451545.0)).toBe('2000-01-01T11:58:50.816Z');
    expect(jdTdbToIsoUtc(2440587.5)).toBe('1969-12-31T23:58:50.816Z');
  });

  it('parses JPL time uncertainties', () => {
    expect(parseTimeSigmaMinutes('< 00:01')).toBe(0);
    expect(parseTimeSigmaMinutes('00:08')).toBe(8);
    expect(parseTimeSigmaMinutes('01:20')).toBe(80);
    expect(parseTimeSigmaMinutes('2_22:53')).toBe(2 * 1440 + 22 * 60 + 53);
    expect(parseTimeSigmaMinutes('soon')).toBeNull();
    expect(parseTimeSigmaMinutes(null)).toBeNull();
  });

  it('estimates size from brightness like NASA does', () => {
    // NeoWs lists H = 22.02 as 104.85 m to 234.44 m.
    expect(diameterFromH(22.02, 0.25)).toBeCloseTo(104.85, 1);
    expect(diameterFromH(22.02, 0.05)).toBeCloseTo(234.44, 1);
  });

  it('tidies display names', () => {
    expect(displayName('2026 XT4', '       (2026 XT4)')).toBe('2026 XT4');
    expect(displayName('481457', '481457 (2006 XD2)')).toBe('481457 (2006 XD2)');
    expect(displayName('433', '   433 Eros (A898 PA)')).toBe('433 Eros (A898 PA)');
    expect(displayName('2026 XT4', undefined)).toBe('2026 XT4');
  });
});
