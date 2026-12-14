// Words and small lookups for the space weather page that both the Worker
// (headline) and the site use.
import { GEOMAGNETIC_SCALE, geomagneticStorm } from './compare.ts';
import { KP_WINDOW_MS } from './constants.ts';
import type { CmeData, EarthImpact, Eruption, KpData, KpReading } from './types.ts';
import { ascending } from './order.ts';

/** NOAA's storm level for a Kp value, 1 to 5, or null below storm level. */
export const stormLevel = (kp: number): number | null => geomagneticStorm(kp).level || null;

/** Kp as people read it: "4", "2.3", "3.7". NOAA publishes it in thirds. */
export const formatKp = (kp: number): string => (Number.isInteger(kp) ? String(kp) : kp.toFixed(1));

/** The state of Earth's magnetic field in a word or two: "calm", "a moderate storm". */
export function kpWords(kp: number): string {
  const storm = geomagneticStorm(kp);
  if (storm.level > 0) return `${storm.level === 5 ? 'an' : 'a'} ${storm.name} storm`;
  return kp < 3 ? 'calm' : 'unsettled';
}

/**
 * The same words for a reading, following NOAA's own storm level when it
 * gives one: Kp rounded our way can disagree with it near a boundary.
 */
export function readingWords(r: Pick<KpReading, 'kp' | 'storm'>): string {
  const name = r.storm ? GEOMAGNETIC_SCALE.names[r.storm - 1] : undefined;
  if (name) return `${r.storm === 5 ? 'an' : 'a'} ${name} storm`;
  return r.kp < 3 ? 'calm' : 'unsettled';
}

/** The newest value NOAA has measured (not estimated or forecast). */
export function latestMeasured(readings: readonly KpReading[]): KpReading | null {
  for (let i = readings.length - 1; i >= 0; i--) {
    if (readings[i]!.kind === 'observed') return readings[i]!;
  }
  return null;
}

/** The reading whose 3-hour window holds a moment. */
export function readingAt(readings: readonly KpReading[], ms: number): KpReading | null {
  for (let i = readings.length - 1; i >= 0; i--) {
    const start = Date.parse(readings[i]!.at);
    if (ms >= start) return ms < start + KP_WINDOW_MS ? readings[i]! : null;
  }
  return null;
}

/** The highest measured value in the list, for "the week's peak". */
export function peakMeasured(readings: readonly KpReading[]): KpReading | null {
  return readings
    .filter((r) => r.kind === 'observed')
    .reduce<KpReading | null>((best, r) => (!best || r.kp > best.kp ? r : best), null);
}

/** True when NASA's model has the eruption reaching Earth at all. */
export const reachesEarth = (e: Eruption): boolean =>
  e.earth === 'direct' || e.earth === 'glancing' || e.earth === 'minor';

export const EARTH_IMPACT_LABEL: Record<EarthImpact, string> = {
  direct: 'Heading for Earth',
  glancing: 'Glancing blow at Earth',
  minor: 'Minor brush with Earth',
  none: 'Misses Earth',
  'not-modelled': 'Not modelled',
};

/** Eruptions the model still expects at Earth, soonest first. */
export function upcomingArrivals(eruptions: readonly Eruption[], nowMs: number): Eruption[] {
  return eruptions
    .filter((e) => reachesEarth(e) && e.earthArrivalAt && Date.parse(e.earthArrivalAt) > nowMs)
    .sort((a, b) => ascending(a.earthArrivalAt!, b.earthArrivalAt!));
}

export type SpaceSuperlative = 'fastest' | 'widest';

export const SPACE_SUPERLATIVE_LABEL: Record<SpaceSuperlative, string> = {
  fastest: 'Fastest this week',
  widest: 'Widest this week',
};

const top = (eruptions: readonly Eruption[], score: (e: Eruption) => number | null) =>
  eruptions.reduce<Eruption | null>((best, e) => {
    const s = score(e);
    return s !== null && (!best || s > score(best)!) ? e : best;
  }, null);

/** The week's record holders. A label needs at least two eruptions to mean anything. */
export function findSpaceSuperlatives(
  eruptions: readonly Eruption[],
): Record<SpaceSuperlative, Eruption | null> {
  if (eruptions.length < 2) return { fastest: null, widest: null };
  return {
    fastest: top(eruptions, (e) => e.speedKms),
    widest: top(eruptions, (e) => e.halfAngleDeg),
  };
}

/** Labels an eruption has earned: ["Fastest this week"]. */
export function spaceSuperlativesOf(
  e: Eruption,
  superlatives: Record<SpaceSuperlative, Eruption | null>,
): string[] {
  return (Object.keys(superlatives) as SpaceSuperlative[])
    .filter((key) => superlatives[key]?.id === e.id)
    .map((key) => SPACE_SUPERLATIVE_LABEL[key]);
}

/** "the eruption of Dec 10" needs the visitor's time zone, so the caller formats the day. */
export const eruptionName = (e: Eruption, day: (iso: string) => string): string =>
  `Eruption of ${day(e.startAt)}`;

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/**
 * One or two calm sentences about the week. Either half can be missing (its
 * job has not run yet). `weekday` puts the next arrival in the visitor's own
 * time zone; the Worker leaves it out.
 */
export function spaceWeatherHeadline(
  kp: KpData | null,
  cme: CmeData | null,
  nowMs: number,
  weekday?: (iso: string) => string,
): string {
  const parts: string[] = [];
  if (cme) {
    const n = cme.eruptions.length;
    parts.push(
      n === 0
        ? 'No eruptions have left the Sun in the past 7 days.'
        : `The Sun launched ${count(n, 'eruption', 'eruptions')} in 7 days.`,
    );
    const due = upcomingArrivals(cme.eruptions, nowMs);
    if (due.length > 0) {
      const gentle = due.every((e) => e.earth !== 'direct');
      const first = due[0]!;
      const verb = gentle ? 'brushing past' : 'reaching';
      const day = weekday?.(first.earthArrivalAt!);
      parts.push(
        due.length === 1
          ? `NASA\u2019s model has one ${verb} Earth ${day ? `around ${day}` : 'in the next few days'}.`
          : `NASA\u2019s model has ${due.length} ${verb} Earth${day ? `, the first around ${day}` : ' in the next few days'}.`,
      );
    } else if (cme.eruptions.some((e) => e.earth !== 'not-modelled')) {
      parts.push('None is expected to reach Earth in the coming days.');
    }
  }
  const now = kp && latestMeasured(kp.readings);
  if (now) {
    const scale = `Kp ${formatKp(now.kp)} out of 9`;
    // Sentence and words both follow NOAA's storm level ("Unsettled in ... is
    // under way" came from mixing it with our rounding).
    const words = readingWords(now);
    parts.push(
      now.storm
        ? `${words.charAt(0).toUpperCase()}${words.slice(1)} in Earth\u2019s magnetic field is under way: ${scale}.`
        : `Earth\u2019s magnetic field is ${words}: ${scale}.`,
    );
  }
  return parts.join(' ');
}
