// Which source refreshes when.
//
// The Worker has ONE cron trigger, every 10 minutes (the free plan allows 5
// triggers per account, so we spend one). That gives 144 slots a day, all in
// UTC. Each job owns the slots where `slot % every === offset`.
//
// Rules, enforced by test/unit/schedule.test.ts:
//   - at most one job per slot: a cron invocation gets 10 ms of CPU on the
//     free plan, so each run handles one source;
//   - upstream calls per day are fixed by this table and nothing else, so
//     visitor traffic can never reach NASA or JPL.

export const SLOT_MINUTES = 10;
export const SLOTS_PER_DAY = (24 * 60) / SLOT_MINUTES;

/**
 * New Earth photos copied into KV per run. EPIC publishes 13 to 22 a day, so
 * 8 runs of 6 keep up, and one run stays far inside the limits on
 * subrequests (50) and CPU time.
 */
export const EPIC_PHOTOS_PER_RUN = 6;

export type JobName = 'asteroids' | 'sentry' | 'eonet' | 'epic' | 'kp' | 'cme' | 'apod' | 'iss';

export interface JobSpec {
  name: JobName;
  /** Run every N slots. */
  every: number;
  /** ...at this slot within each cycle. */
  offset: number;
  /** Upstream HTTP requests one run makes, at most. */
  upstreamCalls: number;
}

export const JOBS: readonly JobSpec[] = [
  // 00:00, 03:00, 06:00 ... UTC. Two calls: all flybys, and hazardous only.
  { name: 'asteroids', every: 18, offset: 0, upstreamCalls: 2 },
  // 23:50 UTC, so the midnight asteroid run sees today's watch list.
  { name: 'sentry', every: 144, offset: 143, upstreamCalls: 1 },
  // 00:20, 02:20 ... UTC. Open natural events.
  { name: 'eonet', every: 12, offset: 2, upstreamCalls: 1 },
  // 00:50, 03:50 ... UTC. The photo list, plus up to EPIC_PHOTOS_PER_RUN new images.
  { name: 'epic', every: 18, offset: 5, upstreamCalls: 1 + EPIC_PHOTOS_PER_RUN },
  // 00:10, 01:10 ... UTC. Two calls to NOAA: measured Kp, and the 3-day forecast.
  // Kp is a 3-hour index, so an hourly look is plenty.
  { name: 'kp', every: 6, offset: 1, upstreamCalls: 2 },
  // 01:20, 03:20 ... UTC. The week's eruptions on the Sun, from NASA DONKI.
  { name: 'cme', every: 12, offset: 8, upstreamCalls: 1 },
  // 00:30, 02:30 ... UTC. The picture-of-the-day feed. A new picture appears once a
  // day (05:05 UTC in the recording), so the 06:30 run is normally the one that finds it.
  { name: 'apod', every: 12, offset: 3, upstreamCalls: 1 },
  // 02:40, 05:40 ... UTC. The space station's orbit from CelesTrak, which looks for new
  // data every 2 hours, asks clients to fetch once per update at most, and answers a
  // repeat with HTTP 403. Every 3 hours never asks twice inside one of its updates.
  { name: 'iss', every: 18, offset: 16, upstreamCalls: 1 },
];

/** Minutes between runs of a job. */
export const cadenceMinutes = (name: JobName): number =>
  JOBS.find((j) => j.name === name)!.every * SLOT_MINUTES;

/** The 10-minute slot (0..143) a UTC timestamp falls in. */
export function slotOf(epochMs: number): number {
  const d = new Date(epochMs);
  return Math.floor((d.getUTCHours() * 60 + d.getUTCMinutes()) / SLOT_MINUTES);
}

/** The job that owns a slot, if any. */
export function jobForSlot(slot: number): JobName | null {
  return JOBS.find((j) => slot % j.every === j.offset)?.name ?? null;
}

/** Slots no job owns. On these an empty cache may be filled (see `runScheduled`). */
export const IDLE_SLOTS: readonly number[] = Array.from(
  { length: SLOTS_PER_DAY },
  (_, i) => i,
).filter((slot) => jobForSlot(slot) === null);

/** Position of an idle slot among the day's idle slots, or null if a job owns it. */
export function idleIndex(slot: number): number | null {
  const i = IDLE_SLOTS.indexOf(slot);
  return i < 0 ? null : i;
}
