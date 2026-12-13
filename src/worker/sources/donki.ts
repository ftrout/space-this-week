// NASA DONKI coronal mass ejections -> Eruption[].
// Fields we depend on are documented in test/fixtures/FIELDS.md.
import { z } from 'zod';
import {
  CmeDataSchema,
  type CmeData,
  type EarthImpact,
  type Eruption,
  type Source,
} from '../../shared/types.ts';
import { plainText } from './eonet.ts';
import { MAX_BAD_ROW_SHARE, UpstreamShapeError } from './errors.ts';
import { ascending, descending } from '../../shared/order.ts';

export const DONKI_SOURCE: Source = {
  name: 'DONKI, the Space Weather Database Of Notifications, Knowledge, Information',
  url: 'https://ccmc.gsfc.nasa.gov/tools/DONKI/',
  credit: 'NASA Community Coordinated Modeling Center',
};

/** DONKI writes UTC to the minute: "2026-12-12T00:48Z". */
const donkiTime = z
  .string()
  .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?Z$/)
  .transform((s) => new Date(s).toISOString());
const maybe = <T extends z.ZodType>(schema: T) => schema.nullable().optional();

const ImpactSchema = z.object({
  location: z.string().trim().min(1),
  arrivalTime: donkiTime,
  isGlancingBlow: maybe(z.boolean()),
});

const ModelRunSchema = z.object({
  modelCompletionTime: donkiTime,
  estimatedShockArrivalTime: maybe(donkiTime),
  isEarthGB: maybe(z.boolean()),
  isEarthMinorImpact: maybe(z.boolean()),
  impactList: maybe(z.array(z.unknown())),
});

const AnalysisSchema = z.object({
  isMostAccurate: maybe(z.boolean()),
  time21_5: maybe(donkiTime),
  latitude: maybe(z.number()),
  longitude: maybe(z.number()),
  halfAngle: maybe(z.number()),
  speed: maybe(z.number()),
  enlilList: maybe(z.array(z.unknown())),
});

const CmeSchema = z.object({
  activityID: z.string().min(1),
  startTime: donkiTime,
  sourceLocation: maybe(z.string()),
  activeRegionNum: maybe(z.number()),
  note: maybe(z.string()),
  link: z.url(),
  cmeAnalyses: maybe(z.array(z.unknown())),
});

/** Notes are a forecaster's working text; keep the page readable. */
const NOTE_MAX = 700;

const within = (n: number | null | undefined, lo: number, hi: number): number | null =>
  n != null && n >= lo && n <= hi ? n : null;

/** Every readable entry of a list that may be missing. */
function readable<T>(list: unknown[] | null | undefined, schema: z.ZodType<T>): T[] {
  return (list ?? []).flatMap((item) => {
    const parsed = schema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

function toEruption(raw: unknown): Eruption | null {
  const parsed = CmeSchema.safeParse(raw);
  if (!parsed.success) return null;
  const c = parsed.data;

  const analyses = readable(c.cmeAnalyses, AnalysisSchema);
  const analysis = analyses.find((a) => a.isMostAccurate) ?? analyses.at(-1) ?? null;
  const run =
    readable(analysis?.enlilList, ModelRunSchema).sort((a, b) =>
      descending(a.modelCompletionTime, b.modelCompletionTime),
    )[0] ?? null;

  const arrival = run?.estimatedShockArrivalTime ?? null;
  const earth: EarthImpact = !run
    ? 'not-modelled'
    : !arrival
      ? 'none'
      : run.isEarthGB
        ? 'glancing'
        : run.isEarthMinorImpact
          ? 'minor'
          : 'direct';

  // Longitude runs -180..180 from the Sun-Earth line; fold anything else into that range.
  const lon = analysis?.longitude;
  const lonDeg = lon == null ? null : ((((lon + 180) % 360) + 360) % 360) - 180;
  const note = plainText(c.note ?? '');
  const speed = analysis?.speed;

  return {
    id: c.activityID,
    startAt: c.startTime,
    speedKms: speed != null && speed > 0 ? speed : null,
    halfAngleDeg: within(analysis?.halfAngle, 0.5, 180),
    latDeg: within(analysis?.latitude, -90, 90),
    lonDeg,
    measuredAt: analysis?.time21_5 ?? null,
    sourceLocation: c.sourceLocation?.trim() || null,
    activeRegion:
      c.activeRegionNum != null && Number.isInteger(c.activeRegionNum) && c.activeRegionNum > 0
        ? c.activeRegionNum
        : null,
    note: note.length > NOTE_MAX ? `${note.slice(0, NOTE_MAX).trimEnd()}\u2026` : note,
    link: c.link,
    earth,
    earthArrivalAt: earth === 'none' || earth === 'not-modelled' ? null : arrival,
    modelledAt: run?.modelCompletionTime ?? null,
    reaches: readable(run?.impactList, ImpactSchema)
      .map((i) => ({ place: i.location, arrivalAt: i.arrivalTime, glancing: !!i.isGlancingBlow }))
      .sort((a, b) => ascending(a.arrivalAt, b.arrivalAt)),
  };
}

/**
 * Validates the response and returns the week's eruptions, oldest first.
 * An empty list is a real answer (a quiet Sun). Throws `UpstreamShapeError`
 * on a wrong shape or too many unreadable entries, so the last good data
 * stays in KV.
 */
export function normalizeDonkiCme(
  raw: unknown,
  window: { windowStart: string; windowEnd: string },
): CmeData {
  if (!Array.isArray(raw)) {
    throw new UpstreamShapeError('DONKI: expected a list of eruptions');
  }
  const eruptions = raw.flatMap((row) => {
    const e = toEruption(row);
    return e ? [e] : [];
  });
  const bad = raw.length - eruptions.length;
  if (raw.length > 0 && bad / raw.length > MAX_BAD_ROW_SHARE) {
    throw new UpstreamShapeError(`DONKI: ${bad} of ${raw.length} eruptions were unreadable`);
  }
  // DONKI can list one event twice while a record is being revised.
  const byId = new Map(eruptions.map((e) => [e.id, e]));
  const sorted = [...byId.values()].sort(
    (a, b) => ascending(a.startAt, b.startAt) || ascending(a.id, b.id),
  );
  return CmeDataSchema.parse({ ...window, eruptions: sorted });
}
