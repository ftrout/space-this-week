// The normalized shapes stored in KV and returned by /api/*.
//
// This file is the contract between the Worker and the frontend. The Worker
// imports the zod schemas and validates before every KV write. The frontend
// uses `import type` only, so zod never ships to the browser.
import { z } from 'zod';

const isoUtc = z.iso.datetime();

/** Where a payload came from. Shown as a credit on every page that uses it. */
export const SourceSchema = z.object({
  /** Short name, e.g. "JPL Close Approach Data". */
  name: z.string().min(1),
  /** Human-facing page for the data set (not the API call). */
  url: z.url(),
  /** Credit line, e.g. "NASA/JPL-Caltech". */
  credit: z.string().min(1),
});
export type Source = z.infer<typeof SourceSchema>;

/** Wrapper around everything we cache. */
export const envelopeSchema = <T extends z.ZodType>(data: T) =>
  z.object({
    schemaVersion: z.literal(1),
    /** When we last fetched this successfully from upstream (UTC). */
    fetchedAt: isoUtc,
    /** After this moment the UI calls the data out as stale (UTC). */
    staleAfter: isoUtc,
    source: z.array(SourceSchema).min(1),
    data,
  });

export interface Envelope<T> {
  schemaVersion: 1;
  fetchedAt: string;
  staleAfter: string;
  source: Source[];
  data: T;
}

/** What every /api/<feature> route returns. Never an error page. */
export type ApiResponse<T> =
  { ok: true; payload: Envelope<T> } | { ok: false; reason: 'no-data-yet' | 'unavailable' };

// --- Asteroids -------------------------------------------------------------

export const FlybySchema = z.object({
  /** JPL primary designation: "2026 XT4" or, for numbered objects, "481457". */
  id: z.string().min(1),
  /** Display name: "2026 XT4" or "481457 (2006 XD2)". */
  name: z.string().min(1),
  /** JPL Small-Body Database page for this object. */
  jplUrl: z.url(),
  /** Moment of closest approach (UTC). */
  approachAt: isoUtc,
  /** 3-sigma uncertainty of that moment, in minutes. 0 means under a minute. */
  timeUncertaintyMin: z.number().nonnegative().nullable(),
  /** Nominal miss distance from Earth's centre, km. */
  missKm: z.number().positive(),
  /** 3-sigma closest and farthest miss distance, km. */
  missMinKm: z.number().positive(),
  missMaxKm: z.number().positive(),
  /** Nominal miss distance in lunar distances. */
  missLd: z.number().positive(),
  /** Speed relative to Earth at closest approach, km/s. */
  speedKms: z.number().positive(),
  /** Speed far from Earth, before its gravity speeds the object up, km/s. */
  vInfKms: z.number().nonnegative().nullable(),
  /** Absolute magnitude H (brightness); smaller is bigger. */
  absMagH: z.number().nullable(),
  /** Diameter range in metres. Equal when measured; null when unknown. */
  diameterMinM: z.number().positive().nullable(),
  diameterMaxM: z.number().positive().nullable(),
  /** True when the diameter was measured, false when estimated from H. */
  diameterMeasured: z.boolean(),
  /** JPL classifies it as a "potentially hazardous asteroid". */
  hazardous: z.boolean(),
  /** On JPL's Sentry watch list. Null when that list could not be loaded. */
  sentry: z.boolean().nullable(),
});
export type Flyby = z.infer<typeof FlybySchema>;

export const AsteroidsDataSchema = z.object({
  /** Start (inclusive) and end (exclusive) of the window, UTC. */
  windowStart: isoUtc,
  windowEnd: isoUtc,
  /** Sorted by `approachAt`, earliest first. */
  flybys: z.array(FlybySchema),
});
export type AsteroidsData = z.infer<typeof AsteroidsDataSchema>;
export const AsteroidsEnvelopeSchema = envelopeSchema(AsteroidsDataSchema);

/** Designations on JPL's Sentry impact-monitoring list. */
export const SentryDataSchema = z.object({
  designations: z.array(z.string().min(1)).min(1),
});
export type SentryData = z.infer<typeof SentryDataSchema>;
export const SentryEnvelopeSchema = envelopeSchema(SentryDataSchema);

// --- Home page summary -----------------------------------------------------

export const FeatureSummarySchema = z.object({
  /** One plain-English sentence or two about this week. */
  headline: z.string().min(1),
  fetchedAt: isoUtc,
  staleAfter: isoUtc,
});
export type FeatureSummary = z.infer<typeof FeatureSummarySchema>;

/** One entry per shipped feature. Features are added as they ship. */
export const SummaryDataSchema = z.object({
  asteroids: FeatureSummarySchema.optional(),
});
export type SummaryData = z.infer<typeof SummaryDataSchema>;

// --- KV keys ---------------------------------------------------------------

/** Every key in the STW_CACHE namespace. Bump the prefix on a breaking change. */
export const KV_KEYS = {
  asteroids: 'v1:asteroids',
  sentry: 'v1:asteroids:sentry',
  summary: 'v1:summary',
} as const;
