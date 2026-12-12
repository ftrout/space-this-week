import { describe, expect, it } from 'vitest';
import { KP_WINDOW_MS } from '../../src/shared/constants.ts';
import { KpDataSchema } from '../../src/shared/types.ts';
import { UpstreamShapeError } from '../../src/worker/sources/errors.ts';
import { normalizeKp } from '../../src/worker/sources/swpc.ts';
import { fixtureJson, fixtureKp, SPACE_NOW } from './fixtures.ts';

const now = new Date(SPACE_NOW);
const observed = () => fixtureJson<Record<string, unknown>[]>('swpc/planetary-k-index.json');
const forecast = () =>
  fixtureJson<Record<string, unknown>[]>('swpc/planetary-k-index-forecast.json');
const count = (data: { readings: { kind: string }[] }, kind: string) =>
  data.readings.filter((r) => r.kind === kind).length;

describe('normalizeKp', () => {
  it('merges the measured values and the forecast into one list, oldest first', () => {
    const data = fixtureKp();
    expect(KpDataSchema.safeParse(data).success).toBe(true);
    expect(data.readings).toHaveLength(75);
    expect(count(data, 'observed')).toBe(56); // 7 days x 8 a day
    expect(count(data, 'estimated')).toBe(2);
    expect(count(data, 'predicted')).toBe(17);
    expect(data.readings[0]).toEqual({
      at: '2026-12-05T18:00:00.000Z',
      kp: 2,
      kind: 'observed',
      storm: null,
    });
    expect(data.readings.at(-1)).toMatchObject({ at: '2026-12-15T00:00:00.000Z', kp: 2.67 });
    expect(data.forecastFetchedAt).toBe(SPACE_NOW);
  });

  it('keeps one reading every 3 hours with no gaps', () => {
    const times = fixtureKp().readings.map((r) => Date.parse(r.at));
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBe(KP_WINDOW_MS);
  });

  it('reads time tags as UTC although they carry no zone', () => {
    const latest = fixtureKp()
      .readings.filter((r) => r.kind === 'observed')
      .at(-1);
    expect(latest).toMatchObject({ at: '2026-12-12T15:00:00.000Z', kp: 1 });
  });

  it('works from the measured values alone, with no forecast', () => {
    const data = normalizeKp({ observed: observed(), forecast: null, previous: null, now });
    expect(count(data, 'observed')).toBe(56);
    expect(count(data, 'predicted')).toBe(0);
    expect(data.forecastFetchedAt).toBeNull();
  });

  it('keeps the stored forecast when a refresh brings none', () => {
    const previous = fixtureKp();
    const later = new Date('2026-12-12T20:40:00.000Z');
    const data = normalizeKp({ observed: observed(), forecast: null, previous, now: later });
    expect(count(data, 'predicted')).toBe(17);
    expect(count(data, 'estimated')).toBe(2);
    expect(data.forecastFetchedAt).toBe(SPACE_NOW);
  });

  it('works from the forecast file alone, which repeats the measured values', () => {
    const data = normalizeKp({ observed: null, forecast: forecast(), previous: null, now });
    expect(data.readings).toEqual(fixtureKp().readings);
  });

  it('uses a readable file when the other one is broken', () => {
    const data = normalizeKp({
      observed: { error: 'maintenance' },
      forecast: forecast(),
      previous: null,
      now,
    });
    expect(data.readings).toHaveLength(75);
  });

  it('takes NOAA\u2019s storm level when given, and works it out otherwise', () => {
    const rows = forecast();
    rows[rows.length - 1] = { ...rows.at(-1), kp: 6.33, noaa_scale: 'G2' };
    rows[rows.length - 2] = { ...rows.at(-2), kp: 4.67, noaa_scale: null };
    const data = normalizeKp({ observed: observed(), forecast: rows, previous: null, now });
    expect(data.readings.at(-1)).toMatchObject({ kp: 6.33, storm: 2 });
    expect(data.readings.at(-2)).toMatchObject({ kp: 4.67, storm: 1 });
  });

  it('drops a few unreadable rows but rejects a file that is mostly unreadable', () => {
    const rows = observed();
    rows[3] = { time_tag: 'yesterday', Kp: 2 };
    rows[4] = { ...rows[4], Kp: 12 };
    const data = normalizeKp({ observed: rows, forecast: null, previous: null, now });
    expect(data.readings.every((r) => r.kp <= 9)).toBe(true);

    const mostlyBad = observed().map((row, i) => (i % 2 ? { ...row, Kp: 'n/a' } : row));
    expect(() => normalizeKp({ observed: mostlyBad, forecast: null, previous: null, now })).toThrow(
      UpstreamShapeError,
    );
  });

  it('rejects the old header-row shape, a non-list, and nothing at all', () => {
    const oldShape = [
      ['time_tag', 'Kp', 'a_running', 'station_count'],
      ['2026-12-12 15:00:00.000', '1.00', '4', '8'],
    ];
    for (const bad of [oldShape, { message: 'Service unavailable' }, 'oops', []]) {
      expect(() => normalizeKp({ observed: bad, forecast: null, previous: null, now })).toThrow(
        UpstreamShapeError,
      );
    }
    expect(() => normalizeKp({ observed: null, forecast: null, previous: null, now })).toThrow(
      UpstreamShapeError,
    );
  });

  it('rejects measured values dated in the future', () => {
    const early = new Date('2026-12-12T08:10:00.000Z');
    expect(() =>
      normalizeKp({ observed: observed(), forecast: null, previous: null, now: early }),
    ).toThrow(/future/);
  });

  it('rejects a forecast file with no measured values when there is nothing else', () => {
    const onlyPredicted = forecast().filter((r) => r['observed'] === 'predicted');
    expect(() =>
      normalizeKp({ observed: null, forecast: onlyPredicted, previous: null, now }),
    ).toThrow(/no measured/);
  });
});
