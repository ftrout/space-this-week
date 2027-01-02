// The refresh jobs. Each one: fetch -> validate -> normalize -> validate ->
// write KV. If anything before the write throws, KV is not touched and the
// site keeps serving the last good data.
import {
  CME_WINDOW_DAYS,
  EVENT_WINDOW_DAYS,
  FLYBY_MAX_DISTANCE_AU,
  MS_PER_DAY,
  WINDOW_DAYS,
} from '../shared/constants.ts';
import { apodHeadline } from '../shared/apod.ts';
import { ISS_CATALOG_NUMBER, issSummaryHeadline } from '../shared/iss.ts';
import { earthHeadline } from '../shared/earth.ts';
import { asteroidHeadline } from '../shared/headline.ts';
import { spaceWeatherHeadline } from '../shared/space-weather.ts';
import {
  ApodEnvelopeSchema,
  IssEnvelopeSchema,
  AsteroidsEnvelopeSchema,
  CmeEnvelopeSchema,
  EarthEventsEnvelopeSchema,
  EarthPhotosEnvelopeSchema,
  KpEnvelopeSchema,
  KV_KEYS,
  SentryEnvelopeSchema,
  SummaryDataSchema,
  type CmeData,
  type EarthPhoto,
  type EarthPhotosData,
  type Envelope,
  type FeatureSummary,
  type KpData,
  type SentryData,
  type SummaryData,
} from '../shared/types.ts';
import type { Deps, Env } from './env.ts';
import { readJson, remove, writeBytes, writeJson } from './kv.ts';
import {
  cadenceMinutes,
  EPIC_PHOTOS_PER_RUN,
  idleIndex,
  jobForSlot,
  slotOf,
  type JobName,
} from './schedule.ts';
import { APOD_SOURCE, normalizeApodFeed } from './sources/apod-feed.ts';
import { CAD_SOURCE, normalizeCad } from './sources/cad.ts';
import { CELESTRAK_SOURCE, normalizeIssElements } from './sources/celestrak.ts';
import { DONKI_SOURCE, normalizeDonkiCme } from './sources/donki.ts';
import { EONET_SOURCE, normalizeEonet } from './sources/eonet.ts';
import { EPIC_SOURCE, looksLikeJpeg, normalizeEpicList } from './sources/epic.ts';
import { UpstreamShapeError } from './sources/errors.ts';
import { normalizeSentry, SENTRY_SOURCE } from './sources/sentry.ts';
import { normalizeKp, SWPC_SOURCE } from './sources/swpc.ts';
import { fetchBytes, fetchJson, fetchText, type RetryOnce } from './upstream.ts';
import { ascending } from '../shared/order.ts';

/** Data is called stale after two missed refreshes, plus some slack. */
const staleAfter = (job: JobName, now: Date): string =>
  new Date(now.getTime() + (2 * cadenceMinutes(job) + 30) * 60_000).toISOString();

const isoDay = (d: Date): string => d.toISOString().slice(0, 10);

/** The home page reads one key with every feature's headline. */
async function writeSummary(
  env: Env,
  now: Date,
  feature: keyof SummaryData,
  entry: FeatureSummary,
): Promise<void> {
  const summary = (await readJson<SummaryData>(env, KV_KEYS.summary, now.getTime())) ?? {};
  await writeJson(env, KV_KEYS.summary, SummaryDataSchema.parse({ ...summary, [feature]: entry }));
}

export async function refreshAsteroids(env: Env, deps: Deps): Promise<string> {
  const now = deps.now();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const end = new Date(start.getTime() + WINDOW_DAYS * MS_PER_DAY);

  const query =
    `${env.JPL_SSD_BASE}/cad.api?date-min=${isoDay(start)}&date-max=${isoDay(end)}` +
    `&dist-max=${FLYBY_MAX_DISTANCE_AU}`;
  const [all, hazardous, sentry] = await Promise.all([
    fetchJson(deps, `${query}&diameter=true&fullname=true`),
    fetchJson(deps, `${query}&pha=true`),
    readJson<Envelope<SentryData>>(env, KV_KEYS.sentry, now.getTime()),
  ]);

  const data = normalizeCad({
    all,
    hazardous,
    sentry: sentry ? new Set(sentry.data.designations) : null,
    windowStart: start.toISOString(),
    windowEnd: end.toISOString(),
  });
  const envelope = AsteroidsEnvelopeSchema.parse({
    schemaVersion: 1,
    fetchedAt: now.toISOString(),
    staleAfter: staleAfter('asteroids', now),
    source: sentry ? [CAD_SOURCE, SENTRY_SOURCE] : [CAD_SOURCE],
    data,
  });
  await writeJson(env, KV_KEYS.asteroids, envelope);
  await writeSummary(env, now, 'asteroids', {
    headline: asteroidHeadline(data),
    fetchedAt: envelope.fetchedAt,
    staleAfter: envelope.staleAfter,
  });
  return `${data.flybys.length} flybys`;
}

export async function refreshSentry(env: Env, deps: Deps): Promise<string> {
  const now = deps.now();
  const data = normalizeSentry(await fetchText(deps, `${env.JPL_SSD_BASE}/sentry.api`));
  const envelope = SentryEnvelopeSchema.parse({
    schemaVersion: 1,
    fetchedAt: now.toISOString(),
    staleAfter: staleAfter('sentry', now),
    source: [SENTRY_SOURCE],
    data,
  });
  await writeJson(env, KV_KEYS.sentry, envelope);
  return `${data.designations.length} objects on the watch list`;
}

/** EONET waits this long on each try. Shared Cloudflare IPs often see HTTP 429. */
export const EONET_TIMEOUT_MS = 20_000;
const EONET_RETRY: RetryOnce = { retryOnce: true };

export async function refreshEonet(env: Env, deps: Deps): Promise<string> {
  const now = deps.now();
  const raw = await fetchJson(
    deps,
    `${env.EONET_BASE}/api/v3/events?status=open&days=${EVENT_WINDOW_DAYS}&limit=200`,
    EONET_TIMEOUT_MS,
    EONET_RETRY,
  );
  const data = normalizeEonet(raw, {
    windowStart: new Date(now.getTime() - EVENT_WINDOW_DAYS * MS_PER_DAY).toISOString(),
    windowEnd: now.toISOString(),
  });
  const envelope = EarthEventsEnvelopeSchema.parse({
    schemaVersion: 1,
    fetchedAt: now.toISOString(),
    staleAfter: staleAfter('eonet', now),
    source: [EONET_SOURCE],
    data,
  });
  await writeJson(env, KV_KEYS.earthEvents, envelope);
  await writeSummary(env, now, 'earth', {
    headline: earthHeadline(data),
    fetchedAt: envelope.fetchedAt,
    staleAfter: envelope.staleAfter,
  });
  return `${data.events.length} open events`;
}

/** How many of the newest photos stay in KV. About two days of frames. */
const PHOTOS_KEPT = 24;
/** A 1080-pixel EPIC JPEG is about 250 KB. Anything far bigger is not one. */
const MAX_PHOTO_BYTES = 3_000_000;

/**
 * Lists EPIC's latest photos and copies the ones we do not hold yet into KV,
 * a few per run, so the browser can load them from us and never from NASA.
 * The list in KV only ever names photos whose bytes are stored.
 */
export async function refreshEpic(env: Env, deps: Deps): Promise<string> {
  const now = deps.now();
  const listings = normalizeEpicList(await fetchJson(deps, `${env.EPIC_BASE}/api/natural`));
  const previous = await readJson<Envelope<EarthPhotosData>>(
    env,
    KV_KEYS.earthPhotos,
    now.getTime(),
  );
  const held = new Map((previous?.data.photos ?? []).map((p) => [p.id, p]));

  // Newest first, so a visitor always gets the latest picture soonest.
  const wanted = listings
    .filter((l) => !held.has(l.id))
    .reverse()
    .slice(0, EPIC_PHOTOS_PER_RUN);
  const copied = await Promise.all(
    wanted.map(async (l): Promise<EarthPhoto | null> => {
      try {
        const bytes = await fetchBytes(deps, env.EPIC_BASE + l.imagePath, MAX_PHOTO_BYTES);
        if (!looksLikeJpeg(bytes)) return null;
        await writeBytes(env, KV_KEYS.earthPhotoImage + l.id, bytes);
        return {
          id: l.id,
          takenAt: l.takenAt,
          centerLat: l.centerLat,
          centerLon: l.centerLon,
          distanceKm: l.distanceKm,
          bytes: bytes.byteLength,
        };
      } catch {
        return null;
      }
    }),
  );
  const added = copied.filter((p): p is EarthPhoto => p !== null);
  const failed = wanted.length - added.length;
  // With nothing to show, a run that copied nothing has failed. With photos
  // already held, the list is still true, so it is written: one image that
  // never downloads must not hold the list back until EPIC's next day.
  if (failed > 0 && added.length === 0 && held.size === 0) {
    throw new UpstreamShapeError(`EPIC: none of ${wanted.length} new photos could be copied`);
  }

  const all = [...held.values(), ...added].sort((a, b) => ascending(a.takenAt, b.takenAt));
  const photos = all.slice(-PHOTOS_KEPT);
  const kept = new Set(photos.map((p) => p.id));
  // Photos that age out now stay stored until the next run: a page that loaded
  // the list a moment ago (it is cached for minutes) may still ask for them.
  const leaving = all.slice(0, -PHOTOS_KEPT).map((p) => p.id);
  // Those that left the list in the previous run have been unlisted for a
  // whole run, and go now. One that cannot be deleted is tried again next
  // time; it never fails the run.
  const due = (previous?.data.retired ?? []).filter((id) => !kept.has(id));
  const deleted = await Promise.allSettled(
    due.map((id) => remove(env, KV_KEYS.earthPhotoImage + id)),
  );
  const stuck = due.filter((_, i) => deleted[i]!.status === 'rejected');
  const retired = [...leaving, ...stuck].slice(0, 100);
  const envelope = EarthPhotosEnvelopeSchema.parse({
    schemaVersion: 1,
    fetchedAt: now.toISOString(),
    staleAfter: staleAfter('epic', now),
    source: [EPIC_SOURCE],
    data: { photos, ...(retired.length > 0 && { retired }) },
  });
  await writeJson(env, KV_KEYS.earthPhotos, envelope);
  const skipped = failed > 0 ? ` (${failed} could not be copied)` : '';
  const strays = stuck.length > 0 ? `, ${stuck.length} old photos left to delete next time` : '';
  return `${added.length} new photos${skipped}, ${photos.length} held${strays}`;
}

/** A stored envelope's data, or null once it has passed its `staleAfter`. */
function unlessStale<T>(envelope: Envelope<T> | null, now: Date): T | null {
  return envelope && Date.parse(envelope.staleAfter) > now.getTime() ? envelope.data : null;
}

/**
 * The space weather card on the home page is one sentence from two sources.
 * Whichever job has just run rewrites it, with the other half read from KV.
 * The card carries the fresh half's dates, so a stored half that has gone
 * stale is left out rather than passed off as new.
 */
async function writeSpaceWeatherSummary(
  env: Env,
  now: Date,
  kp: KpData | null,
  cme: CmeData | null,
  fresh: { fetchedAt: string; staleAfter: string },
): Promise<void> {
  await writeSummary(env, now, 'spaceWeather', {
    headline: spaceWeatherHeadline(kp, cme, now.getTime()),
    ...fresh,
  });
}

/**
 * NOAA's Kp index: the measured values and the 3-day forecast. Either file
 * alone is enough to refresh; with neither, KV is left as it is.
 */
export async function refreshKp(env: Env, deps: Deps): Promise<string> {
  const now = deps.now();
  const base = `${env.SWPC_BASE}/products`;
  const [observed, forecast, previous, cme] = await Promise.all([
    fetchJson(deps, `${base}/noaa-planetary-k-index.json`).catch(() => null),
    fetchJson(deps, `${base}/noaa-planetary-k-index-forecast.json`).catch(() => null),
    readJson<Envelope<KpData>>(env, KV_KEYS.spaceWeatherKp, now.getTime()),
    readJson<Envelope<CmeData>>(env, KV_KEYS.spaceWeatherCme, now.getTime()),
  ]);
  if (observed === null && forecast === null) {
    throw new UpstreamShapeError('NOAA Kp: neither the index nor the forecast could be fetched');
  }
  const data = normalizeKp({ observed, forecast, previous: previous?.data ?? null, now });
  const envelope = KpEnvelopeSchema.parse({
    schemaVersion: 1,
    fetchedAt: now.toISOString(),
    staleAfter: staleAfter('kp', now),
    source: [SWPC_SOURCE],
    data,
  });
  await writeJson(env, KV_KEYS.spaceWeatherKp, envelope);
  await writeSpaceWeatherSummary(env, now, data, unlessStale(cme, now), envelope);
  const predicted = data.readings.filter((r) => r.kind === 'predicted').length;
  return `${data.readings.length - predicted} measured, ${predicted} forecast`;
}

/** The week's eruptions on the Sun, from NASA DONKI. The one job that sends a key. */
export async function refreshCme(env: Env, deps: Deps): Promise<string> {
  const now = deps.now();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(today.getTime() - CME_WINDOW_DAYS * MS_PER_DAY);
  // DEMO_KEY is for a first look only: about 10 calls an hour per address.
  const key = env.NASA_API_KEY?.trim() || 'DEMO_KEY';
  const raw = await fetchJson(
    deps,
    `${env.NASA_API_BASE}/DONKI/CME?startDate=${isoDay(start)}&endDate=${isoDay(today)}` +
      `&api_key=${encodeURIComponent(key)}`,
  );
  const data = normalizeDonkiCme(raw, {
    windowStart: start.toISOString(),
    windowEnd: new Date(today.getTime() + MS_PER_DAY).toISOString(),
  });
  const envelope = CmeEnvelopeSchema.parse({
    schemaVersion: 1,
    fetchedAt: now.toISOString(),
    staleAfter: staleAfter('cme', now),
    source: [DONKI_SOURCE],
    data,
  });
  await writeJson(env, KV_KEYS.spaceWeatherCme, envelope);
  const kp = await readJson<Envelope<KpData>>(env, KV_KEYS.spaceWeatherKp, now.getTime());
  await writeSpaceWeatherSummary(env, now, unlessStale(kp, now), data, envelope);
  return `${data.eruptions.length} eruptions`;
}

/**
 * NASA's Astronomy Picture of the Day, from the APOD site's own feed: the
 * last 30 days of titles, credits, explanations and picture addresses. Only
 * words and addresses are stored; the pictures stay on NASA's server.
 */
export async function refreshApod(env: Env, deps: Deps): Promise<string> {
  const now = deps.now();
  const xml = await fetchText(
    deps,
    `${env.NASA_SCIENCE_BASE}/feed/apod-basic/`,
    'application/rss+xml, application/xml;q=0.9, text/xml;q=0.8',
  );
  const data = normalizeApodFeed(xml);
  const envelope = ApodEnvelopeSchema.parse({
    schemaVersion: 1,
    fetchedAt: now.toISOString(),
    staleAfter: staleAfter('apod', now),
    source: [APOD_SOURCE],
    data,
  });
  await writeJson(env, KV_KEYS.apod, envelope);
  await writeSummary(env, now, 'apod', {
    headline: apodHeadline(data),
    fetchedAt: envelope.fetchedAt,
    staleAfter: envelope.staleAfter,
  });
  return `${data.entries.length} days, newest ${data.entries[0]!.date}`;
}

/**
 * How long the station job waits for CelesTrak. From Cloudflare's network it
 * took longer than the usual 12 s on every run from 2026-12-13 to 12-15, so the
 * live site never stored an orbit. A cron run may wait this long: waiting for
 * an answer uses no CPU time.
 */
export const CELESTRAK_TIMEOUT_MS = 60_000;

/**
 * The space station's orbit, from CelesTrak. One small request. A refusal
 * (CelesTrak answers HTTP 403 to a repeat inside one of its 2-hour updates)
 * is an ordinary failed refresh: the last good orbit stays, and is still
 * good for days.
 */
export async function refreshIss(env: Env, deps: Deps): Promise<string> {
  const now = deps.now();
  const raw = await fetchJson(
    deps,
    `${env.CELESTRAK_BASE}/NORAD/elements/gp.php?CATNR=${ISS_CATALOG_NUMBER}&FORMAT=JSON`,
    CELESTRAK_TIMEOUT_MS,
  );
  const data = normalizeIssElements(raw, now);
  const envelope = IssEnvelopeSchema.parse({
    schemaVersion: 1,
    fetchedAt: now.toISOString(),
    staleAfter: staleAfter('iss', now),
    source: [CELESTRAK_SOURCE],
    data,
  });
  await writeJson(env, KV_KEYS.iss, envelope);
  await writeSummary(env, now, 'iss', {
    headline: issSummaryHeadline(data),
    fetchedAt: envelope.fetchedAt,
    staleAfter: envelope.staleAfter,
  });
  return `orbit measured ${data.epoch}`;
}

const RUNNERS: Record<JobName, (env: Env, deps: Deps) => Promise<string>> = {
  asteroids: refreshAsteroids,
  sentry: refreshSentry,
  eonet: refreshEonet,
  epic: refreshEpic,
  kp: refreshKp,
  cme: refreshCme,
  apod: refreshApod,
  iss: refreshIss,
};
const isJobName = (s: string): s is JobName => Object.hasOwn(RUNNERS, s);

/** The KV key whose absence means a job has never succeeded. */
const KEY_OF: Record<JobName, string> = {
  asteroids: KV_KEYS.asteroids,
  sentry: KV_KEYS.sentry,
  eonet: KV_KEYS.earthEvents,
  epic: KV_KEYS.earthPhotos,
  kp: KV_KEYS.spaceWeatherKp,
  cme: KV_KEYS.spaceWeatherCme,
  apod: KV_KEYS.apod,
  iss: KV_KEYS.iss,
};
/**
 * Jobs that may run early, on an idle slot, while their key is missing or
 * their stored data is past `staleAfter`. The idle slots take them in turn,
 * so an empty cache fills one job per idle slot in this order, a missed
 * refresh is tried again before the job's next own slot, and a job that keeps
 * failing is tried on every seventh idle slot only (9 times a day at most),
 * without holding up the others. The space station's orbit is left out on
 * purpose: CelesTrak blocks clients that repeat refused requests. It arrives
 * with its own slot, within three hours, even when the stored orbit is stale.
 */
const BOOTSTRAP_ORDER: JobName[] = ['sentry', 'asteroids', 'eonet', 'epic', 'kp', 'cme', 'apod'];

export interface RunResult {
  job: JobName | null;
  ok: boolean;
  detail: string;
}

/** Run one job and never throw: a failed refresh must not take anything down. */
export async function runJob(job: JobName, env: Env, deps: Deps): Promise<RunResult> {
  try {
    const detail = await RUNNERS[job](env, deps);
    console.log(JSON.stringify({ event: 'refresh', job, ok: true, detail }));
    return { job, ok: true, detail };
  } catch (err) {
    // A key must never reach the logs, whatever an error message quotes.
    const detail = (err instanceof Error ? `${err.name}: ${err.message}` : String(err)).replace(
      /api_key=[^&\s"']+/g,
      'api_key=(hidden)',
    );
    console.error(JSON.stringify({ event: 'refresh', job, ok: false, detail }));
    return { job, ok: false, detail };
  }
}

/**
 * Entry point for the cron trigger.
 *
 * Normally runs the job that owns the current 10-minute slot. Two extras:
 *   - `cron` of the form `job:<name>` runs that job now. Real triggers only
 *     ever send the expression from wrangler.jsonc, so this is reachable only
 *     through the local test endpoint (see README).
 *   - on an idle slot, the job whose turn it is (see BOOTSTRAP_ORDER) runs if
 *     its key is missing from KV or its stored `staleAfter` is at or before
 *     this slot, so a fresh deploy fills itself in within about an hour and a
 *     half, a missed refresh can recover before the job's next own slot, and
 *     a job that keeps failing cannot eat the day's call budget.
 */
export async function runScheduled(
  env: Env,
  deps: Deps,
  scheduledTime: number,
  cron: string,
): Promise<RunResult> {
  if (cron.startsWith('job:')) {
    const name = cron.slice(4);
    if (isJobName(name)) return runJob(name, env, deps);
    return { job: null, ok: false, detail: `unknown job "${name}"` };
  }
  const slot = slotOf(scheduledTime);
  const due = jobForSlot(slot);
  if (due) return runJob(due, env, deps);

  const turn = BOOTSTRAP_ORDER[(idleIndex(slot) ?? 0) % BOOTSTRAP_ORDER.length]!;
  if (await idleSlotShouldRun(env, turn, scheduledTime)) return runJob(turn, env, deps);
  return { job: null, ok: true, detail: 'idle slot' };
}

/** True when this idle-slot job has never stored data, or that data is stale. */
async function idleSlotShouldRun(env: Env, job: JobName, scheduledTime: number): Promise<boolean> {
  const stored = await readJson<{ staleAfter?: unknown }>(env, KEY_OF[job], scheduledTime);
  if (stored === null) return true;
  return typeof stored.staleAfter === 'string' && Date.parse(stored.staleAfter) <= scheduledTime;
}
