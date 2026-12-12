// Picture of the day: the helpers both the Worker and the page use.
// No zod here: the browser imports this file.
import type { ApodData, ApodEntry, RichText } from './types.ts';

/** The gallery shows the newest week; the list goes as far back as the feed does. */
export const APOD_GALLERY_DAYS = 7;

/** The only place pictures and videos are loaded from. */
export const APOD_ASSET_ORIGIN = 'https://assets.science.nasa.gov';
export const APOD_ARCHIVE_URL = 'https://science.nasa.gov/apod/archive/';

const ORIGINAL = `${APOD_ASSET_ORIGIN}/content/dam/`;
const RESIZED = `${APOD_ASSET_ORIGIN}/dynamicimage/assets/`;

/** Longest side in pixels. Both are sizes NASA's own page asks for. */
export type ApodImageBox = 400 | 1024;

/**
 * The same picture, made smaller by NASA's server: the address NASA's own
 * page uses. The full-size files run to several megabytes.
 */
export function apodImageUrl(imageUrl: string, box: ApodImageBox): string {
  if (!imageUrl.startsWith(ORIGINAL)) return imageUrl;
  return `${RESIZED}${imageUrl.slice(ORIGINAL.length)}?w=${box}&h=${box}&fit=clip`;
}

export const richToText = (runs: RichText): string => runs.map((run) => run.text).join('');

/** Words after which a full stop does not end a sentence. */
const ABBREVIATION = /(?:^|[\s(])(?:[A-Z]|Dr|Mr|Mrs|Ms|St|vs|etc|approx|ca|No|Fig|e\.g|i\.e)\.$/;

/**
 * The opening of a text: whole sentences up to about `maxChars`, always at
 * least one. A first sentence that is too long is cut at a word, with "…".
 */
export function leadSentences(text: string, maxChars = 220): string {
  const sentences: string[] = [];
  let current = '';
  for (const piece of text.trim().split(/(?<=[.?!][\u201d"')]?)\s+(?=[A-Z\u201c"(])/)) {
    current = current ? `${current} ${piece}` : piece;
    if (ABBREVIATION.test(current)) continue;
    sentences.push(current);
    current = '';
  }
  if (current) sentences.push(current);
  let lead = '';
  for (const sentence of sentences) {
    const next = lead ? `${lead} ${sentence}` : sentence;
    if (lead && next.length > maxChars) break;
    lead = next;
  }
  if (lead.length <= maxChars * 1.5) return lead;
  const cut = lead.slice(0, maxChars);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:]$/, '')}\u2026`;
}

/** The newest week, newest first. */
export const galleryWeek = (data: ApodData): ApodEntry[] =>
  data.entries.slice(0, APOD_GALLERY_DAYS);

export const isVideo = (entry: ApodEntry): boolean => entry.media !== 'picture';

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

/** One or two calm sentences. Names no weekday: the Worker writes it for everyone. */
export function apodHeadline(data: ApodData): string {
  const latest = data.entries[0];
  if (!latest) return '';
  const what = isVideo(latest)
    ? 'astronomy picture of the day is a video,'
    : 'astronomy picture is';
  const first = `NASA\u2019s latest ${what} \u201c${latest.title}\u201d.`;
  const week = galleryWeek(data);
  if (week.length < 2) return first;
  const videos = week.filter(isVideo).length;
  const brought =
    videos === 0
      ? `${count(week.length, 'picture')}, one each day`
      : `${count(week.length - videos, 'picture')} and ${count(videos, 'video')}`;
  return `${first} The past ${week.length} days brought ${brought}.`;
}

export const wordCount = (runs: RichText): number =>
  richToText(runs).split(/\s+/).filter(Boolean).length;

export const linkCount = (runs: RichText): number =>
  runs.filter((run) => run.href !== undefined).length;

/** Whole days from one calendar day ("2026-12-09") to another. */
export const daysApart = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** Longer than this without a new picture is worth saying so: NASA posts daily. */
export const APOD_LATE_AFTER_HOURS = 36;

/** True when the newest picture is older than a daily series should allow. */
export const apodIsLate = (data: ApodData, nowMs: number): boolean => {
  const latest = data.entries[0];
  return !!latest && nowMs - Date.parse(latest.publishedAt) > APOD_LATE_AFTER_HOURS * 3_600_000;
};

/** The credit cut to its first name or two, for a caption: "ESA/Gaia/DPAC". */
export function shortCredit(entry: ApodEntry, maxChars = 60): string {
  const full = creditText(entry);
  if (full.length <= maxChars) return full;
  const first = full.split(/\s*;\s*/)[0]!;
  if (first.length <= maxChars) return `${first} and others`;
  const cut = first.slice(0, maxChars);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(','), cut.lastIndexOf(' '))).replace(/[,(]\s*$/, '')} and others`;
}

/** "picture" or "video", for sentences. */
export const kindWord = (entry: ApodEntry): 'picture' | 'video' =>
  isVideo(entry) ? 'video' : 'picture';

/**
 * The credit as one line of plain text, without a leading "Credit:" (the feed
 * writes it on some days and not on others; the page supplies its own label).
 */
export const creditText = (entry: ApodEntry): string =>
  richToText(entry.credit)
    .replace(/^(image\s+)?credits?\s*(&|and)?\s*(copyright)?\s*:\s*/i, '')
    .replace(/\s+([,;)])/g, '$1')
    .replace(/\(\s+/g, '(')
    .trim();
