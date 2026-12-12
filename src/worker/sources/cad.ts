// JPL SBDB Close Approach Data API -> Flyby[].
// Fields we depend on are documented in test/fixtures/FIELDS.md.
import { z } from 'zod';
import {
  ALBEDO_BRIGHT,
  ALBEDO_DARK,
  AU_KM,
  JD_UNIX_EPOCH,
  LUNAR_DISTANCE_KM,
  MS_PER_DAY,
  TDB_MINUS_UTC_MS,
} from '../../shared/constants.ts';
import {
  AsteroidsDataSchema,
  type AsteroidsData,
  type Flyby,
  type Source,
} from '../../shared/types.ts';

export const CAD_SOURCE: Source = {
  name: 'JPL Small-Body Database, Close Approach Data',
  url: 'https://cneos.jpl.nasa.gov/ca/',
  credit: 'NASA/JPL-Caltech',
};

/** The response wrapper. `fields` and `data` are absent when `count` is 0. */
const CadResponseSchema = z.object({
  signature: z.object({ source: z.string().includes('Close Approach') }),
  count: z.coerce.number().int().nonnegative(),
  fields: z.array(z.string()).optional(),
  data: z.array(z.array(z.string().nullable())).optional(),
});

const numeric = z.string().transform((s, ctx) => {
  const n = Number(s);
  if (s.trim() === '' || !Number.isFinite(n)) {
    ctx.addIssue({ code: 'custom', message: `not a number: "${s}"` });
    return z.NEVER;
  }
  return n;
});
const positive = numeric.refine((n) => n > 0, 'must be positive');

/** One row, after pairing values with their column names. */
const CadRowSchema = z.object({
  des: z.string().trim().min(1),
  fullname: z.string().trim().min(1).optional(),
  jd: positive,
  dist: positive,
  dist_min: positive,
  dist_max: positive,
  v_rel: positive,
  v_inf: numeric.nullable().optional(),
  t_sigma_f: z.string().nullable().optional(),
  h: numeric.nullable().optional(),
  diameter: positive.nullable().optional(),
});
type CadRow = z.infer<typeof CadRowSchema>;

/** Share of unparseable rows above which we reject the whole response. */
const MAX_BAD_ROW_SHARE = 0.1;

export class UpstreamShapeError extends Error {
  override name = 'UpstreamShapeError';
}

/** Pair each positional row with the column names from `fields`. */
function rowsByName(raw: unknown, what: string): Record<string, string | null>[] {
  const parsed = CadResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new UpstreamShapeError(
      `${what}: unexpected response shape: ${parsed.error.issues[0]?.message}`,
    );
  }
  const { count, fields = [], data = [] } = parsed.data;
  if (count !== data.length) {
    throw new UpstreamShapeError(`${what}: count is ${count} but there are ${data.length} rows`);
  }
  return data.map((row) => Object.fromEntries(fields.map((name, i) => [name, row[i] ?? null])));
}

/** JPL's Julian date in TDB -> ISO UTC string. */
export function jdTdbToIsoUtc(jd: number): string {
  return new Date((jd - JD_UNIX_EPOCH) * MS_PER_DAY - TDB_MINUS_UTC_MS).toISOString();
}

/** "< 00:01" -> 0, "01:20" -> 80, "2_22:53" -> 4253. Null when unreadable. */
export function parseTimeSigmaMinutes(s: string | null | undefined): number | null {
  if (!s) return null;
  const t = s.trim();
  if (t.startsWith('<')) return 0;
  const m = /^(?:(\d+)_)?(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return null;
  return Number(m[1] ?? 0) * 1440 + Number(m[2]) * 60 + Number(m[3]);
}

/** Diameter in metres for absolute magnitude `h` and geometric albedo `p`. */
export function diameterFromH(h: number, albedo: number): number {
  return (1329 / Math.sqrt(albedo)) * 10 ** (-h / 5) * 1000;
}

/** "       (2026 XT4)" -> "2026 XT4"; "481457 (2006 XD2)" stays as is. */
export function displayName(des: string, fullname: string | undefined): string {
  const full = fullname?.trim();
  if (!full) return des;
  const bare = /^\((.+)\)$/.exec(full);
  return bare?.[1] ?? full;
}

/** Round to `digits` decimals: stored numbers should not claim false precision. */
const round = (n: number, digits = 0): number => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};
const roundOrNull = (n: number | null, digits: number): number | null =>
  n === null ? null : round(n, digits);

function toFlyby(row: CadRow, hazardous: Set<string>, sentry: Set<string> | null): Flyby {
  const measuredM = row.diameter != null ? row.diameter * 1000 : null;
  const h = row.h ?? null;
  return {
    id: row.des,
    name: displayName(row.des, row.fullname),
    jplUrl: `https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=${encodeURIComponent(row.des)}`,
    approachAt: jdTdbToIsoUtc(row.jd),
    timeUncertaintyMin: parseTimeSigmaMinutes(row.t_sigma_f),
    missKm: round(row.dist * AU_KM),
    missMinKm: round(row.dist_min * AU_KM),
    missMaxKm: round(row.dist_max * AU_KM),
    missLd: round((row.dist * AU_KM) / LUNAR_DISTANCE_KM, 4),
    speedKms: round(row.v_rel, 3),
    vInfKms: row.v_inf != null && row.v_inf >= 0 ? round(row.v_inf, 3) : null,
    absMagH: h,
    diameterMinM: roundOrNull(measuredM ?? (h != null ? diameterFromH(h, ALBEDO_BRIGHT) : null), 1),
    diameterMaxM: roundOrNull(measuredM ?? (h != null ? diameterFromH(h, ALBEDO_DARK) : null), 1),
    diameterMeasured: measuredM != null,
    hazardous: hazardous.has(row.des),
    sentry: sentry ? sentry.has(row.des) : null,
  };
}

export interface NormalizeCadInput {
  /** Response of the main query: every close approach in the window. */
  all: unknown;
  /** Response of the same query with `pha=true`. */
  hazardous: unknown;
  /** Designations on the Sentry list, or null if that list is unavailable. */
  sentry: Set<string> | null;
  windowStart: string;
  windowEnd: string;
}

/**
 * Validates both responses and returns the normalized week of flybys.
 * Throws `UpstreamShapeError` instead of returning anything doubtful: an
 * empty list, too many unreadable rows, or a wrong shape all count as a
 * failed refresh, so the last good data stays in KV.
 */
export function normalizeCad(input: NormalizeCadInput): AsteroidsData {
  const rows = rowsByName(input.all, 'close approaches');
  if (rows.length === 0) {
    // There are always dozens of objects within 0.5 au in any week.
    throw new UpstreamShapeError('close approaches: empty list, refusing to replace good data');
  }
  const hazardous = new Set<string>();
  for (const row of rowsByName(input.hazardous, 'hazardous list')) {
    const des = row['des']?.trim();
    if (!des) throw new UpstreamShapeError('hazardous list: row without a designation');
    hazardous.add(des);
  }

  const flybys: Flyby[] = [];
  let bad = 0;
  for (const row of rows) {
    const parsed = CadRowSchema.safeParse(row);
    if (parsed.success) flybys.push(toFlyby(parsed.data, hazardous, input.sentry));
    else bad++;
  }
  if (bad / rows.length > MAX_BAD_ROW_SHARE) {
    throw new UpstreamShapeError(`close approaches: ${bad} of ${rows.length} rows were unreadable`);
  }

  flybys.sort((a, b) => a.approachAt.localeCompare(b.approachAt));
  // Final gate: nothing leaves this function unless it matches the contract.
  return AsteroidsDataSchema.parse({
    windowStart: input.windowStart,
    windowEnd: input.windowEnd,
    flybys,
  });
}
