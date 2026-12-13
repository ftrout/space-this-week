// NOAA SWPC planetary K index (measured values and the 3-day forecast) -> KpData.
// Fields we depend on are documented in test/fixtures/FIELDS.md.
import { z } from 'zod';
import { KP_WINDOW_MS, MS_PER_DAY } from '../../shared/constants.ts';
import { stormLevel } from '../../shared/space-weather.ts';
import {
  KpDataSchema,
  type KpData,
  type KpKind,
  type KpReading,
  type Source,
} from '../../shared/types.ts';
import { MAX_BAD_ROW_SHARE, UpstreamShapeError } from './errors.ts';
import { ascending } from '../../shared/order.ts';

export const SWPC_SOURCE: Source = {
  name: 'Planetary K index and 3-day forecast',
  url: 'https://www.swpc.noaa.gov/products/planetary-k-index',
  credit: 'NOAA Space Weather Prediction Center',
};

/** "2026-12-12T15:00:00": UTC, with no zone written. */
const timeTag = z
  .string()
  .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/)
  .transform((s) => new Date(`${s}Z`).toISOString());
const kpValue = z.number().min(0).max(9);

const ObservedRowSchema = z.object({ time_tag: timeTag, Kp: kpValue });
const ForecastRowSchema = z.object({
  time_tag: timeTag,
  kp: kpValue,
  observed: z.enum(['observed', 'estimated', 'predicted']),
  noaa_scale: z.string().nullable().optional(),
});

/** How many days of measurements to keep in front of the forecast. */
const DAYS_KEPT = 7;

/** Parse a product's rows, or throw if it is not a list or too much of it is unreadable. */
function rows<T>(raw: unknown, schema: z.ZodType<T>, what: string): T[] {
  if (!Array.isArray(raw)) throw new UpstreamShapeError(`NOAA ${what}: expected a list`);
  const good = raw.flatMap((row) => {
    const parsed = schema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
  const bad = raw.length - good.length;
  if (good.length === 0 || bad / raw.length > MAX_BAD_ROW_SHARE) {
    throw new UpstreamShapeError(`NOAA ${what}: ${bad} of ${raw.length} rows were unreadable`);
  }
  return good;
}

/** NOAA's own storm level when it gives one ("G2"), else worked out from Kp. */
const storm = (kp: number, scale?: string | null): number | null => {
  const given = /^G([1-5])$/.exec(scale ?? '');
  return given ? Number(given[1]) : stormLevel(kp);
};

export interface KpInput {
  /** Body of the measured-values product, or null if it could not be fetched. */
  observed: unknown;
  /** Body of the forecast product, or null if it could not be fetched. */
  forecast: unknown;
  /** What is in KV now, so a missed forecast keeps the predictions we have. */
  previous: KpData | null;
  now: Date;
}

/**
 * Merges the two products into one list. Measured values come from the first
 * product when we have it; everything else from the forecast. Either product
 * alone is enough. Throws `UpstreamShapeError` if neither is usable, so the
 * last good data stays in KV.
 */
export function normalizeKp(input: KpInput): KpData {
  const { previous, now } = input;
  // A product that is present but unreadable counts as missing if the other one is fine.
  let firstError: unknown = null;
  const attempt = <T>(read: () => T[]): T[] | null => {
    try {
      return read();
    } catch (err) {
      firstError ??= err;
      return null;
    }
  };
  const observed =
    input.observed === null
      ? null
      : attempt(() => rows(input.observed, ObservedRowSchema, 'Kp index'));
  const forecast =
    input.forecast === null
      ? null
      : attempt(() => rows(input.forecast, ForecastRowSchema, 'Kp forecast'));
  if (!observed && !forecast) {
    throw firstError ?? new UpstreamShapeError('NOAA Kp: neither product was available');
  }

  const byTime = new Map<string, KpReading>();
  const scales = new Map<string, string | null | undefined>();
  for (const row of forecast ?? []) {
    const kind: KpKind = row.observed;
    scales.set(row.time_tag, row.noaa_scale);
    byTime.set(row.time_tag, {
      at: row.time_tag,
      kp: row.kp,
      kind,
      storm: storm(row.kp, row.noaa_scale),
    });
  }
  for (const row of observed ?? []) {
    byTime.set(row.time_tag, {
      at: row.time_tag,
      kp: row.Kp,
      kind: 'observed',
      storm: storm(row.Kp, scales.get(row.time_tag)),
    });
  }
  const measured = [...byTime.values()].filter((r) => r.kind === 'observed');
  const lastMeasured = measured.reduce((latest, r) => (r.at > latest ? r.at : latest), '');
  if (!lastMeasured) throw new UpstreamShapeError('NOAA Kp: no measured values');

  let forecastFetchedAt: string | null = null;
  if (forecast?.some((r) => r.observed === 'predicted')) {
    forecastFetchedAt = now.toISOString();
  } else if (previous?.forecastFetchedAt) {
    // No forecast this time: keep the stored one for the hours not yet measured.
    const kept = previous.readings.filter((r) => r.kind !== 'observed' && r.at > lastMeasured);
    for (const r of kept) if (!byTime.has(r.at)) byTime.set(r.at, r);
    if (kept.length > 0) forecastFetchedAt = previous.forecastFetchedAt;
  }

  const from = new Date(Date.parse(lastMeasured) - DAYS_KEPT * MS_PER_DAY).toISOString();
  const readings = [...byTime.values()]
    .filter((r) => r.at > from)
    .sort((a, b) => ascending(a.at, b.at));
  // A measurement can never be for a window that has not started yet.
  if (Date.parse(lastMeasured) > now.getTime() + KP_WINDOW_MS) {
    throw new UpstreamShapeError('NOAA Kp: measured values are dated in the future');
  }
  return KpDataSchema.parse({ readings, forecastFetchedAt });
}
