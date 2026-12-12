import { describe, expect, it } from 'vitest';
import { cmeSpeedClass } from '../../src/shared/compare.ts';
import { CmeDataSchema } from '../../src/shared/types.ts';
import { normalizeDonkiCme } from '../../src/worker/sources/donki.ts';
import { UpstreamShapeError } from '../../src/worker/sources/errors.ts';
import { CME_WINDOW, fixtureEruptions, fixtureJson } from './fixtures.ts';

type Raw = Record<string, unknown> & { cmeAnalyses: Record<string, unknown>[] | null };
const raw = () => fixtureJson<Raw[]>('donki/cme-7d.json');
const byId = (id: string) => fixtureEruptions().eruptions.find((e) => e.id === id)!;

describe('normalizeDonkiCme', () => {
  it('returns the recorded week, oldest first', () => {
    const data = fixtureEruptions();
    expect(CmeDataSchema.safeParse(data).success).toBe(true);
    expect(data.eruptions).toHaveLength(15);
    expect(data.windowStart).toBe(CME_WINDOW.windowStart);
    const times = data.eruptions.map((e) => e.startAt);
    expect(times).toEqual([...times].sort());
    expect(times[0]).toBe('2026-12-05T06:53:00.000Z');
  });

  it('reads speed, width, direction and where it came from', () => {
    expect(byId('2026-12-12T00:48:00-CME-001')).toMatchObject({
      startAt: '2026-12-12T00:48:00.000Z',
      speedKms: 673,
      halfAngleDeg: 37,
      latDeg: 33,
      lonDeg: 74,
      measuredAt: '2026-12-12T06:06:00.000Z',
      sourceLocation: 'N15W74',
      activeRegion: 14590,
      link: 'https://ccmc.gsfc.nasa.gov/DONKI/view/CME/49985/-1',
      earth: 'none',
      earthArrivalAt: null,
      modelledAt: '2026-12-12T03:36:00.000Z', // the newer of two runs
    });
  });

  it('uses the measurement marked most accurate, and the newest model run', () => {
    // Two measurements (745 then 789 km/s) and, on the second, two model runs.
    const e = byId('2026-12-06T00:00:00-CME-001');
    expect(e.speedKms).toBe(789);
    expect(e.modelledAt).toBe('2026-12-06T14:22:00.000Z');
  });

  it('turns the model\u2019s Earth flags into one plain answer', () => {
    const tally: Record<string, number> = {};
    for (const e of fixtureEruptions().eruptions) tally[e.earth] = (tally[e.earth] ?? 0) + 1;
    expect(tally).toEqual({ glancing: 3, minor: 2, none: 3, 'not-modelled': 7 });

    expect(byId('2026-12-11T15:48:00-CME-001')).toMatchObject({
      earth: 'glancing',
      earthArrivalAt: '2026-12-14T18:00:00.000Z',
    });
    expect(byId('2026-12-10T05:53:00-CME-001')).toMatchObject({
      earth: 'minor',
      earthArrivalAt: '2026-12-13T16:00:00.000Z',
    });
    // An arrival time is only ever stored with an eruption that reaches Earth.
    for (const e of fixtureEruptions().eruptions) {
      expect(e.earthArrivalAt !== null).toBe(['direct', 'glancing', 'minor'].includes(e.earth));
    }
  });

  it('reads an arrival with neither flag as a direct hit', () => {
    const rows = raw();
    const target = rows.find((r) => r['activityID'] === '2026-12-11T15:48:00-CME-001')!;
    const run = (target.cmeAnalyses![0]!['enlilList'] as Record<string, unknown>[]).at(-1)!;
    run['isEarthGB'] = false;
    const e = normalizeDonkiCme(rows, CME_WINDOW).eruptions.find(
      (x) => x.id === '2026-12-11T15:48:00-CME-001',
    )!;
    expect(e.earth).toBe('direct');
  });

  it('lists the other places the model has it reaching, soonest first', () => {
    const e = byId('2026-12-12T00:48:00-CME-001');
    expect(e.reaches.map((r) => r.place)).toEqual(['Solar Orbiter', 'STEREO A', 'Mars', 'Psyche']);
    expect(e.reaches.find((r) => r.place === 'Mars')).toEqual({
      place: 'Mars',
      arrivalAt: '2026-12-18T02:00:00.000Z',
      glancing: true,
    });
  });

  it('keeps an eruption whose direction or model run is missing', () => {
    const e = byId('2026-12-10T20:00:00-CME-001');
    expect(e).toMatchObject({ speedKms: 387, lonDeg: null, earth: 'not-modelled', reaches: [] });
    expect(e.sourceLocation).toBeNull(); // DONKI sends "" when it is not known
    expect(fixtureEruptions().eruptions.filter((x) => x.lonDeg === null)).toHaveLength(5);
  });

  it('agrees with DONKI\u2019s own speed class for every recorded eruption', () => {
    for (const row of raw()) {
      const analysis = row.cmeAnalyses?.find((a) => a['isMostAccurate']);
      if (!analysis) continue;
      expect(cmeSpeedClass(analysis['speed'] as number).letter).toBe(analysis['type']);
    }
  });

  it('stores notes as plain text of a readable length', () => {
    const rows = raw();
    rows[0]!['note'] = `Flare &amp; eruption.   ${'x'.repeat(900)}`;
    const note = normalizeDonkiCme(rows, CME_WINDOW).eruptions[0]!.note;
    expect(note.startsWith('Flare & eruption. x')).toBe(true);
    expect(note.length).toBeLessThanOrEqual(701);
    expect(note.endsWith('\u2026')).toBe(true);
  });

  it('handles an eruption with no measurements yet', () => {
    const rows = raw();
    rows[0]!.cmeAnalyses = null;
    expect(normalizeDonkiCme(rows, CME_WINDOW).eruptions[0]).toMatchObject({
      speedKms: null,
      halfAngleDeg: null,
      latDeg: null,
      lonDeg: null,
      earth: 'not-modelled',
    });
  });

  it('folds an out-of-range longitude back into -180..180 and drops impossible values', () => {
    const rows = raw();
    const analysis = rows.at(-1)!.cmeAnalyses![0]!;
    analysis['longitude'] = 250;
    analysis['latitude'] = 120;
    analysis['speed'] = -5;
    expect(normalizeDonkiCme(rows, CME_WINDOW).eruptions.at(-1)).toMatchObject({
      lonDeg: -110,
      latDeg: null,
      speedKms: null,
    });
  });

  it('accepts a quiet week with no eruptions', () => {
    expect(normalizeDonkiCme([], CME_WINDOW).eruptions).toEqual([]);
  });

  it('lists an eruption once even if DONKI repeats it', () => {
    const rows = raw();
    expect(normalizeDonkiCme([...rows, rows[0]], CME_WINDOW).eruptions).toHaveLength(15);
  });

  it('drops one unreadable entry but rejects a response that is mostly unreadable', () => {
    const rows: unknown[] = raw();
    rows[2] = { activityID: 'x', startTime: 'not a time' };
    expect(normalizeDonkiCme(rows, CME_WINDOW).eruptions).toHaveLength(14);

    const mostlyBad = raw().map((row, i) => (i % 2 ? { ...row, link: 'nowhere' } : row));
    expect(() => normalizeDonkiCme(mostlyBad, CME_WINDOW)).toThrow(UpstreamShapeError);
  });

  it('rejects an error object in place of the list', () => {
    const rateLimited = { error: { code: 'OVER_RATE_LIMIT', message: 'You have exceeded...' } };
    for (const bad of [rateLimited, null, 'Service Unavailable']) {
      expect(() => normalizeDonkiCme(bad, CME_WINDOW)).toThrow(UpstreamShapeError);
    }
  });
});
