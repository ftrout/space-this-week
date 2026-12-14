// NASA's Astronomy Picture of the Day, from the APOD site's own RSS feed.
// Fields we depend on are documented in test/fixtures/FIELDS.md.
//
// The feed is XML with HTML inside it. Nothing here is passed on as markup:
// we keep words and web links, drop every tag, and accept pictures and
// videos only from NASA's own image server.
import { z } from 'zod';
import {
  ApodEntrySchema,
  type ApodData,
  type ApodEntry,
  type RichText,
  type Source,
} from '../../shared/types.ts';
import { MAX_BAD_ROW_SHARE, UpstreamShapeError } from './errors.ts';
import { descending } from '../../shared/order.ts';

export const APOD_SOURCE: Source = {
  name: 'Astronomy Picture of the Day',
  url: 'https://science.nasa.gov/apod/',
  credit: 'NASA and Michigan Technological University; each picture belongs to its credited author',
};

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  deg: '°',
  times: '×',
  micro: 'µ',
};

/** "&#039;", "&#x27;" and the common names. An unknown name is left as written. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] !== '#') return NAMED[body.toLowerCase()] ?? whole;
    const code = /^#x/i.test(body) ? parseInt(body.slice(2), 16) : Number(body.slice(1));
    // Control characters and anything outside Unicode are dropped.
    return code >= 32 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
      ? String.fromCodePoint(code)
      : '';
  });
}

/** An absolute http or https address, or null. `mailto:`, `javascript:` and the rest go. */
function webLink(raw: string | undefined): string | null {
  if (!raw) return null;
  const value = decodeEntities(raw).trim();
  if (!/^https?:\/\//i.test(value) || /[\s<>"']/.test(value)) return null;
  try {
    // The parsed form: scheme and host in lower case, odd characters encoded.
    const { href } = new URL(value);
    return href.length <= 2000 && !/[\s<>"']/.test(href) ? href : null;
  } catch {
    return null;
  }
}

const TAG = /<\/?([a-z][a-z0-9]*)\b[^>]*>/gi;
const HREF = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i;
/** Tags that end a line of text: read as a space. */
const BREAKS = new Set(['br', 'p', 'div', 'li', 'center', 'hr']);

/**
 * HTML -> words and web links. Every tag is dropped; text inside a link to a
 * web address keeps that address. Returns an empty list for empty input.
 */
export function htmlToRichText(html: string): RichText {
  const runs: RichText = [];
  let href: string | null = null;
  const push = (raw: string): void => {
    const text = decodeEntities(raw).replace(/\s+/g, ' ');
    if (!text) return;
    const last = runs.at(-1);
    if (last && (last.href ?? null) === href) last.text += text;
    else runs.push(href ? { text, href } : { text });
  };
  let at = 0;
  for (const tag of html.matchAll(TAG)) {
    push(html.slice(at, tag.index));
    at = tag.index + tag[0].length;
    const name = tag[1]!.toLowerCase();
    if (name === 'a') {
      const found = tag[0][1] === '/' ? null : HREF.exec(tag[0]);
      href = found ? webLink(found[1] ?? found[2]) : null;
    } else if (BREAKS.has(name)) push(' ');
  }
  push(html.slice(at));

  // Tidy: no doubled spaces across runs, none just inside brackets (credits
  // come as "Mikiya Sato ( Nippon Meteor Society )"), nothing blank at either end.
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i]!;
    run.text = run.text
      .replace(/ {2,}/g, ' ')
      .replace(/([([]) /g, '$1')
      .replace(/ ([)\]])/g, '$1');
    const before = runs[i - 1];
    if (before && (before.text.endsWith(' ') || /[([]$/.test(before.text)))
      run.text = run.text.replace(/^ /, '');
    if (before && /^[)\]]/.test(run.text)) before.text = before.text.replace(/ $/, '');
  }
  if (runs[0]) runs[0].text = runs[0].text.replace(/^ /, '');
  const last = runs.at(-1);
  if (last) last.text = last.text.replace(/ $/, '');
  return runs.filter((run) => run.text !== '');
}

const plain = (html: string): string =>
  htmlToRichText(html)
    .map((run) => run.text)
    .join('');

/** The text of one element, with a CDATA wrapper removed. Null when absent. */
function element(item: string, name: string): string | null {
  const open = item.indexOf(`<${name}>`);
  if (open < 0) return null;
  const start = open + name.length + 2;
  const close = item.indexOf(`</${name}>`, start);
  if (close < 0) return null;
  const body = item.slice(start, close).trim();
  return body.startsWith('<![CDATA[') && body.endsWith(']]>') ? body.slice(9, -3) : body;
}

/** What we read from one `<item>`, before any of it is trusted. */
const ItemSchema = z.object({
  title: z.string().min(1),
  link: z.string().min(1),
  pubDate: z.string().min(1),
  hdurl: z.string().min(1),
  credit: z.string().min(1),
  explanation: z.string().min(1),
  alt: z.string().nullable(),
  /** The day's page as HTML. Only searched for a video. */
  page: z.string().nullable(),
});

/**
 * NASA's page ends every explanation with a teaser for the next day
 * ("Tomorrow's picture: open space"). In an archive "tomorrow" is wrong, so
 * it is cut: everything from that word on, when it comes in the last few words.
 */
const TEASER = /\s*\bTomorrow(?:['\u2019]s\s+\w+)?\s*:.*$/is;
const TEASER_MAX_CHARS = 120;

export function dropTeaser(runs: RichText): RichText {
  const text = runs.map((run) => run.text).join('');
  const tailStart = Math.max(0, text.length - TEASER_MAX_CHARS);
  const found = TEASER.exec(text.slice(tailStart));
  if (!found) return runs;
  const kept: RichText = [];
  let room = tailStart + found.index;
  for (const run of runs) {
    if (room <= 0) break;
    const part = run.text.slice(0, room);
    room -= part.length;
    kept.push({ ...run, text: part });
  }
  return kept.filter((run) => run.text !== '');
}

const ASSET = /^https:\/\/assets\.science\.nasa\.gov\/content\/dam\/[^\s"'<>\\?#]+$/i;
const VIDEO_SOURCE = /<video\b[\s\S]*?<source\b[^>]*?\bsrc\s*=\s*"([^"]+)"/i;

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];
const PAGE_DATE = /\/apod-(\d{4})-([a-z]+)-(\d{1,2})-/;

/**
 * The APOD date: NASA's calendar day, as named in the day's page address
 * (".../apod-2026-december-12-phaethons-brood/"). The publication time is
 * 05:05 UTC on most days, but a picture posted late in the American evening
 * would fall on the next day in UTC. Falls back to the publication time's
 * UTC date when the address does not name a day.
 */
export function apodDate(pageUrl: string, published: Date): string {
  const found = PAGE_DATE.exec(pageUrl);
  const month = found ? MONTHS.indexOf(found[2]!) : -1;
  if (found && month >= 0) {
    const day = new Date(Date.UTC(Number(found[1]), month, Number(found[3])));
    // Only a real date: "february-30" rolls over to March and is not one.
    if (day.getUTCDate() === Number(found[3])) return day.toISOString().slice(0, 10);
  }
  return published.toISOString().slice(0, 10);
}

function toEntry(item: z.infer<typeof ItemSchema>): ApodEntry | null {
  const published = new Date(item.pubDate);
  if (Number.isNaN(published.getTime())) return null;
  const imageUrl = decodeEntities(item.hdurl).trim();
  const pageUrl = decodeEntities(item.link).trim();
  if (!ASSET.test(imageUrl)) return null;

  let media: ApodEntry['media'] = 'picture';
  let videoUrl: string | null = null;
  if (item.page && /<(video|iframe)\b/i.test(item.page)) {
    const src = decodeEntities(VIDEO_SOURCE.exec(item.page)?.[1] ?? '').trim();
    const playable = ASSET.test(src) && /\.(mp4|webm)$/i.test(src);
    media = playable ? 'video' : 'video-elsewhere';
    videoUrl = playable ? src : null;
  }

  const explanation = dropTeaser(htmlToRichText(item.explanation));
  // The feed starts every explanation with the word itself.
  if (explanation[0]) {
    explanation[0].text = explanation[0].text.replace(/^Explanation:\s*/i, '');
    if (!explanation[0].text) explanation.shift();
  }
  return {
    date: apodDate(pageUrl, published),
    publishedAt: published.toISOString(),
    title: plain(item.title),
    pageUrl,
    imageUrl,
    media,
    videoUrl,
    alt: plain(item.alt ?? ''),
    credit: htmlToRichText(item.credit),
    explanation,
  };
}

/**
 * Validates and normalizes the feed. Throws when the body is not the feed we
 * know, when it is empty, or when too many of its items are unreadable, so
 * that a broken response never replaces good data.
 */
export function normalizeApodFeed(xml: unknown): ApodData {
  if (typeof xml !== 'string' || !/<rss[\s>]/.test(xml.slice(0, 2000))) {
    throw new UpstreamShapeError('APOD feed: the response is not an RSS feed');
  }
  const items = xml
    .split('<item>')
    .slice(1)
    .map((part) => part.split('</item>')[0]!);
  if (items.length === 0) {
    throw new UpstreamShapeError('APOD feed: no items, refusing to replace good data');
  }
  const byDate = new Map<string, ApodEntry>();
  let bad = 0;
  for (const item of items) {
    const raw = ItemSchema.safeParse({
      title: element(item, 'title'),
      link: element(item, 'link'),
      pubDate: element(item, 'pubDate'),
      hdurl: element(item, 'apod:hdurl'),
      credit: element(item, 'apod:credit'),
      explanation: element(item, 'apod:explanation'),
      alt: element(item, 'apod:alt'),
      page: element(item, 'content:encoded'),
    });
    const entry = raw.success ? ApodEntrySchema.safeParse(toEntry(raw.data)) : null;
    if (!entry?.success) {
      bad++;
      continue;
    }
    // Should NASA list a day twice, the one nearer the top wins.
    if (!byDate.has(entry.data.date)) byDate.set(entry.data.date, entry.data);
  }
  if (bad / items.length > MAX_BAD_ROW_SHARE || byDate.size === 0) {
    throw new UpstreamShapeError(`APOD feed: ${bad} of ${items.length} items were unreadable`);
  }
  return { entries: [...byDate.values()].sort((a, b) => descending(a.date, b.date)) };
}
