// The refresh jobs. Each one: fetch -> validate -> normalize -> validate ->
// write KV. If anything before the write throws, KV is not touched and the
// site keeps serving the last good data.
import { FLYBY_MAX_DISTANCE_AU, MS_PER_DAY, WINDOW_DAYS } from '../shared/constants.ts';
import { asteroidHeadline } from '../shared/headline.ts';
import {
  AsteroidsEnvelopeSchema,
  KV_KEYS,
  SentryEnvelopeSchema,
  SummaryDataSchema,
  type Envelope,
  type SentryData,
  type SummaryData,
} from '../shared/types.ts';
import type { Deps, Env } from './env.ts';
import { readJson, writeJson } from './kv.ts';
import { cadenceMinutes, jobForSlot, slotOf, type JobName } from './schedule.ts';
import { CAD_SOURCE, normalizeCad } from './sources/cad.ts';
import { normalizeSentry, SENTRY_SOURCE } from './sources/sentry.ts';
import { fetchJson, fetchText } from './upstream.ts';

/** Data is called stale after two missed refreshes, plus some slack. */
const staleAfter = (job: JobName, now: Date): string =>
  new Date(now.getTime() + (2 * cadenceMinutes(job) + 30) * 60_000).toISOString();

const isoDay = (d: Date): string => d.toISOString().slice(0, 10);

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

  // The home page reads one key with every feature's headline.
  const summary = (await readJson<SummaryData>(env, KV_KEYS.summary, now.getTime())) ?? {};
  const next = SummaryDataSchema.parse({
    ...summary,
    asteroids: {
      headline: asteroidHeadline(data),
      fetchedAt: envelope.fetchedAt,
      staleAfter: envelope.staleAfter,
    },
  });
  await writeJson(env, KV_KEYS.summary, next);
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

const RUNNERS: Record<JobName, (env: Env, deps: Deps) => Promise<string>> = {
  asteroids: refreshAsteroids,
  sentry: refreshSentry,
};
const isJobName = (s: string): s is JobName => Object.hasOwn(RUNNERS, s);

/** The KV key whose absence means a job has never succeeded. */
const KEY_OF: Record<JobName, string> = { asteroids: KV_KEYS.asteroids, sentry: KV_KEYS.sentry };
/** Order in which an empty cache is filled, one job per idle slot. */
const BOOTSTRAP_ORDER: JobName[] = ['sentry', 'asteroids'];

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
    const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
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
 *   - on an idle slot, one job whose key is missing from KV runs, so a fresh
 *     deploy fills itself in within about 20 minutes.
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
  const due = jobForSlot(slotOf(scheduledTime));
  if (due) return runJob(due, env, deps);

  for (const job of BOOTSTRAP_ORDER) {
    if ((await readJson(env, KEY_OF[job], scheduledTime)) === null) return runJob(job, env, deps);
  }
  return { job: null, ok: true, detail: 'idle slot' };
}
