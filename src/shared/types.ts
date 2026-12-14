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

// --- Earth right now -------------------------------------------------------

const latitude = z.number().min(-90).max(90);
const longitude = z.number().min(-180).max(180);

/** The four kinds of EONET event the site shows. */
export const EventCategorySchema = z.enum(['storm', 'volcano', 'iceberg', 'wildfire']);
export type EventCategory = z.infer<typeof EventCategorySchema>;

export const TrackPointSchema = z.object({
  at: isoUtc,
  lat: latitude,
  lon: longitude,
  /** Wind in km/h for a storm, area in km² for an iceberg, at that moment. */
  value: z.number().nonnegative().nullable(),
});
export type TrackPoint = z.infer<typeof TrackPointSchema>;

export const EarthEventSchema = z.object({
  /** EONET id, e.g. "EONET_27005". */
  id: z.string().min(1),
  category: EventCategorySchema,
  /** EONET's own title, unchanged. */
  title: z.string().min(1),
  /** The short name inside the title: "Bertrand", "Krakatau", "A76C". */
  name: z.string().min(1),
  /** "Pend Oreille, Washington" or "Indonesia", when the title gives one. */
  place: z.string().min(1).nullable(),
  /** A prescribed burn: a fire lit on purpose and managed. Wildfires only. */
  planned: z.boolean(),
  /** First and latest report (UTC). */
  startedAt: isoUtc,
  updatedAt: isoUtc,
  /** Latest reported position. */
  lat: latitude,
  lon: longitude,
  /** Latest reported area in km² (fires, icebergs). */
  areaKm2: z.number().positive().nullable(),
  /** Latest and highest reported sustained wind in km/h (storms). */
  windKmh: z.number().nonnegative().nullable(),
  peakWindKmh: z.number().nonnegative().nullable(),
  /** Length of the whole reported path in km (storms, icebergs). */
  travelledKm: z.number().nonnegative().nullable(),
  /** Recent positions, oldest first. Empty for things that do not move. */
  track: z.array(TrackPointSchema),
  /** The organisation EONET took the report from. */
  reportedBy: z.object({ name: z.string().min(1), url: z.url() }),
});
export type EarthEvent = z.infer<typeof EarthEventSchema>;

export const EarthEventsDataSchema = z.object({
  /** The 30 days up to the refresh (UTC): the span of the timeline. */
  windowStart: isoUtc,
  windowEnd: isoUtc,
  /** Sorted by `updatedAt`, newest first. */
  events: z.array(EarthEventSchema).min(1),
});
export type EarthEventsData = z.infer<typeof EarthEventsDataSchema>;
export const EarthEventsEnvelopeSchema = envelopeSchema(EarthEventsDataSchema);

/** One full-disc photo from the EPIC camera, copied into our own cache. */
const epicPhotoId = z.string().regex(/^epic_[A-Za-z0-9]{1,8}_\d{14}$/);
export const EarthPhotoSchema = z.object({
  /** EPIC image name, e.g. "epic_1b_20261210000831". Also the file name we serve. */
  id: epicPhotoId,
  takenAt: isoUtc,
  /** The point on Earth directly under the camera. */
  centerLat: latitude,
  centerLon: longitude,
  /** Distance of the DSCOVR spacecraft from Earth's centre, km. */
  distanceKm: z.number().positive(),
  /** Size of the stored JPEG. */
  bytes: z.number().int().positive(),
});
export type EarthPhoto = z.infer<typeof EarthPhotoSchema>;

export const EarthPhotosDataSchema = z.object({
  /** The most recent photos we hold, oldest first. */
  photos: z.array(EarthPhotoSchema).min(1),
  /**
   * Photos that dropped off the list in this refresh. Their bytes are deleted
   * by the next one, so a page that loaded the older list can still show them.
   */
  retired: z.array(epicPhotoId).max(100).optional(),
});
export type EarthPhotosData = z.infer<typeof EarthPhotosDataSchema>;
export const EarthPhotosEnvelopeSchema = envelopeSchema(EarthPhotosDataSchema);

// --- Space weather ---------------------------------------------------------

/** How NOAA labels a Kp value: measured, a running estimate, or forecast. */
export const KpKindSchema = z.enum(['observed', 'estimated', 'predicted']);
export type KpKind = z.infer<typeof KpKindSchema>;

export const KpReadingSchema = z.object({
  /** Start of the 3-hour window the value is for (UTC). */
  at: isoUtc,
  /** Planetary K index, 0 to 9, in thirds (2.33, 2.67). */
  kp: z.number().min(0).max(9),
  kind: KpKindSchema,
  /** NOAA geomagnetic storm level, 1 (minor) to 5 (extreme); null below storm level. */
  storm: z.number().int().min(1).max(5).nullable(),
});
export type KpReading = z.infer<typeof KpReadingSchema>;

export const KpDataSchema = z.object({
  /** About 7 days of measurements, then NOAA's forecast. Oldest first, one per 3 hours. */
  readings: z.array(KpReadingSchema).min(1),
  /** When the forecast part was fetched; null when there is no forecast. */
  forecastFetchedAt: isoUtc.nullable(),
});
export type KpData = z.infer<typeof KpDataSchema>;
export const KpEnvelopeSchema = envelopeSchema(KpDataSchema);

/**
 * What NASA's solar wind model says an eruption does at Earth. "none": it was
 * modelled and is not expected to arrive. "not-modelled": no model run exists.
 */
export const EarthImpactSchema = z.enum(['direct', 'glancing', 'minor', 'none', 'not-modelled']);
export type EarthImpact = z.infer<typeof EarthImpactSchema>;

/** An eruption on the Sun (a coronal mass ejection), from NASA's DONKI. */
export const EruptionSchema = z.object({
  /** DONKI activity id, e.g. "2026-12-12T00:48:00-CME-001". */
  id: z.string().min(1),
  /** When it was first seen leaving the Sun (UTC). */
  startAt: isoUtc,
  /** Measured speed, km/s. Null when no measurement has been published. */
  speedKms: z.number().positive().nullable(),
  /** Half the width of the cloud's cone, degrees. */
  halfAngleDeg: z.number().positive().max(180).nullable(),
  /** Direction, degrees north of the Sun's equator. */
  latDeg: z.number().min(-90).max(90).nullable(),
  /** Direction, degrees west of the line from the Sun to Earth. Null: not measured. */
  lonDeg: z.number().min(-180).max(180).nullable(),
  /** When the front passed 21.5 Sun-radii, where the measurement is made. */
  measuredAt: isoUtc.nullable(),
  /** Where on the Sun's face it came from, as written by forecasters: "N15W74". */
  sourceLocation: z.string().min(1).nullable(),
  /** Number of the sunspot region it came from. */
  activeRegion: z.number().int().positive().nullable(),
  /** The forecasters' own note, plain text. */
  note: z.string(),
  /** This eruption's page in DONKI. */
  link: z.url(),
  earth: EarthImpactSchema,
  /** Predicted arrival at Earth (UTC), when the model expects one. */
  earthArrivalAt: isoUtc.nullable(),
  /** When that model run finished. */
  modelledAt: isoUtc.nullable(),
  /** Other places the model has it reaching: Mars, spacecraft. */
  reaches: z.array(
    z.object({ place: z.string().min(1), arrivalAt: isoUtc, glancing: z.boolean() }),
  ),
});
export type Eruption = z.infer<typeof EruptionSchema>;

export const CmeDataSchema = z.object({
  /** The days asked for (UTC): start of the first, end of the last. */
  windowStart: isoUtc,
  windowEnd: isoUtc,
  /** Sorted by `startAt`, oldest first. A quiet week can have none. */
  eruptions: z.array(EruptionSchema),
});
export type CmeData = z.infer<typeof CmeDataSchema>;
export const CmeEnvelopeSchema = envelopeSchema(CmeDataSchema);

// --- Picture of the day (NASA APOD) ------------------------------------------

/**
 * Text with optional links, in reading order. NASA's feed sends HTML; we keep
 * only the words and the web links, and the page builds them with DOM calls.
 */
export const RichTextSchema = z
  .array(
    z.object({
      text: z.string().min(1).max(4000),
      /** A web address (http or https, nothing else). */
      href: z
        .string()
        .max(2000)
        .regex(/^https?:\/\/[^\s<>"']+$/)
        .optional(),
    }),
  )
  .min(1)
  .max(400);
export type RichText = z.infer<typeof RichTextSchema>;

/** A file on NASA's image server, and nowhere else. No query, no fragment. */
const nasaAsset = (extensions: string): RegExp =>
  new RegExp(
    `^https://assets\\.science\\.nasa\\.gov/content/dam/[^\\s"'<>\\\\?#]+\\.(${extensions})$`,
    'i',
  );

export const ApodEntrySchema = z.object({
  /** NASA's calendar day for this picture: "2026-12-12". Not an instant. */
  date: z.iso.date(),
  /** When NASA posted it (UTC). In the recording, 05:05 UTC on all but one day. */
  publishedAt: z.iso.datetime(),
  title: z.string().min(1).max(300),
  /** This day's page at NASA. */
  pageUrl: z
    .string()
    .max(500)
    .regex(/^https:\/\/science\.nasa\.gov\/[^\s<>"']*$/),
  /** The full-size picture on NASA's server. On a video day, a still frame. */
  imageUrl: z.string().max(500).regex(nasaAsset('jpe?g|png|gif|webp')),
  /**
   * 'video': the day is a video file on NASA's server (`videoUrl`).
   * 'video-elsewhere': a video we do not play; the page links to NASA.
   */
  media: z.enum(['picture', 'video', 'video-elsewhere']),
  videoUrl: z.string().max(500).regex(nasaAsset('mp4|webm')).nullable(),
  /** NASA's own description of the picture for people who cannot see it. May be empty. */
  alt: z.string().max(2000),
  /** Who made the picture. The feed does not say which are in the public domain. */
  credit: RichTextSchema,
  /** NASA's explanation, written by a professional astronomer. */
  explanation: RichTextSchema,
});
export type ApodEntry = z.infer<typeof ApodEntrySchema>;

export const ApodDataSchema = z.object({
  /** One per day, newest first. The feed carries about 30. */
  entries: z.array(ApodEntrySchema).min(1).max(60),
});
export type ApodData = z.infer<typeof ApodDataSchema>;
export const ApodEnvelopeSchema = envelopeSchema(ApodDataSchema);

// --- International Space Station (CelesTrak) --------------------------------

const degrees360 = z.number().min(0).max(360);

/**
 * The station's orbit as CelesTrak publishes it: the standard OMM field
 * names, kept as they are because the SGP4 model is defined on exactly these
 * numbers. The ranges are the station's own, so another satellite's orbit,
 * or a garbled one, cannot pass for it. NASA gives its height as 370 to
 * 460 km, which is 15.35 to 15.66 laps a day.
 */
export const IssElementsSchema = z.object({
  OBJECT_NAME: z.string().min(1).max(60),
  /** International designator: launch year, launch number, piece. */
  OBJECT_ID: z.string().regex(/^\d{4}-\d{3}[A-Z]{1,3}$/),
  /** When the orbit was measured: UTC, written without a zone. */
  EPOCH: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?$/),
  /** Laps of the Earth per day. */
  MEAN_MOTION: z.number().min(15.2).max(15.9),
  ECCENTRICITY: z.number().min(0).max(0.01),
  /** Tilt of the orbit to the equator, degrees. */
  INCLINATION: z.number().min(51).max(52.5),
  RA_OF_ASC_NODE: degrees360,
  ARG_OF_PERICENTER: degrees360,
  MEAN_ANOMALY: degrees360,
  EPHEMERIS_TYPE: z.literal(0),
  CLASSIFICATION_TYPE: z.literal('U'),
  NORAD_CAT_ID: z.literal(25544),
  ELEMENT_SET_NO: z.number().int().min(0).max(9999),
  /** Lap count at the epoch. Five digits upstream, so it has wrapped; not shown. */
  REV_AT_EPOCH: z.number().int().min(0).max(99_999),
  /** Drag term. */
  BSTAR: z.number().min(-0.1).max(0.1),
  MEAN_MOTION_DOT: z.number().min(-0.1).max(0.1),
  MEAN_MOTION_DDOT: z.number().min(-0.1).max(0.1),
});
export type IssElements = z.infer<typeof IssElementsSchema>;

export const IssDataSchema = z.object({
  /** The catalogue's name for it: "ISS (ZARYA)". */
  catalogName: z.string().min(1).max(60),
  /** When the orbit was measured (UTC). Positions drift as this ages. */
  epoch: isoUtc,
  elements: IssElementsSchema,
});
export type IssData = z.infer<typeof IssDataSchema>;
export const IssEnvelopeSchema = envelopeSchema(IssDataSchema);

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
  earth: FeatureSummarySchema.optional(),
  spaceWeather: FeatureSummarySchema.optional(),
  apod: FeatureSummarySchema.optional(),
  iss: FeatureSummarySchema.optional(),
});
export type SummaryData = z.infer<typeof SummaryDataSchema>;

// --- KV keys ---------------------------------------------------------------

/** Every key in the STW_CACHE namespace. Bump the prefix on a breaking change. */
export const KV_KEYS = {
  asteroids: 'v1:asteroids',
  sentry: 'v1:asteroids:sentry',
  earthEvents: 'v1:earth:events',
  earthPhotos: 'v1:earth:epic',
  /** Prefix: one key per stored JPEG, `v1:earth:epic:img:<photo id>`. */
  earthPhotoImage: 'v1:earth:epic:img:',
  spaceWeatherKp: 'v1:space-weather:kp',
  spaceWeatherCme: 'v1:space-weather:cme',
  apod: 'v1:apod',
  iss: 'v1:iss',
  summary: 'v1:summary',
} as const;
