// The guided tour of the picture gallery: 4 to 7 stops built from the feed.
// Pure: anything that depends on the visitor (date formats) is passed in.
import {
  daysApart,
  galleryWeek,
  isVideo,
  kindWord,
  leadSentences,
  linkCount,
  richToText,
  shortCredit,
  wordCount,
} from './apod.ts';
import { apodSeries, REFERENCE } from './compare.ts';
import type { TourStop } from './tour.ts';
import type { ApodData, ApodEntry } from './types.ts';

export interface ApodTourFormat {
  /** "Dec 12" for NASA's calendar day "2026-12-12". */
  day(date: string): string;
  /** "Saturday" for NASA's calendar day. */
  weekday(date: string): string;
  /** "June 16, 1995" for a calendar day. */
  longDate(date: string): string;
  /** "11,503" */
  count(n: number): string;
}

const CAPTION_LEAD_CHARS = 170;

/** NASA's own opening words for a picture, and who made it. */
function about(entry: ApodEntry): string {
  const lead = leadSentences(richToText(entry.explanation), CAPTION_LEAD_CHARS);
  return `NASA\u2019s astronomers begin: \u201c${lead}\u201d ${isVideo(entry) ? 'Video' : 'Picture'}: ${shortCredit(entry)}.`;
}

export function buildApodTour(data: ApodData, fmt: ApodTourFormat): TourStop[] {
  const week = galleryWeek(data);
  const latest = week[0];
  if (!latest) return [];
  const series = apodSeries(latest.date);
  const stop = (id: string, label: string, caption: string, focusId: string | null): TourStop => ({
    id,
    label,
    caption,
    focusId,
    timeMs: null,
  });

  const stops: TourStop[] = [
    stop(
      'overview',
      week.length === 1 ? 'Picture of the day' : `The last ${week.length} days`,
      `NASA has shown a different picture of the universe every day since ${fmt.longDate(REFERENCE.apodFirstDay.value)}: about ${fmt.count(series.dayNumber)} so far. At one a minute, seeing them all would take about ${series.viewing}. ` +
        (week.length === 1 ? 'This is the newest.' : `Here are the newest ${week.length}.`),
      null,
    ),
    stop(
      'latest',
      `Latest \u00b7 ${fmt.weekday(latest.date)}, ${fmt.day(latest.date)}`,
      `\u201c${latest.title}\u201d. ${about(latest)}`,
      latest.date,
    ),
  ];

  // One video, if the week had one: it behaves differently, so it gets a stop.
  const video = week.slice(1).find(isVideo);
  if (video) {
    stops.push(
      stop(
        'video',
        `A video day \u00b7 ${fmt.day(video.date)}`,
        `Not every day is a still picture. \u201c${video.title}\u201d is a video: what hangs here is one frame of it, and it plays only when you press play. ${about(video)}`,
        video.date,
      ),
    );
  }

  // One from the middle of the week and the oldest, skipping any already shown.
  const shown = new Set(stops.map((s) => s.focusId));
  const middle = week.slice(1, -1).filter((e) => !shown.has(e.date) && !isVideo(e));
  const mid = middle[Math.floor((middle.length - 1) / 2)];
  if (mid) {
    const ago = daysApart(mid.date, latest.date);
    stops.push(
      stop(
        'earlier',
        `${ago === 1 ? 'The day before' : `${ago} days earlier`} \u00b7 ${fmt.day(mid.date)}`,
        `\u201c${mid.title}\u201d. ${about(mid)}`,
        mid.date,
      ),
    );
  }
  const oldest = week.at(-1)!;
  if (week.length > 1 && !shown.has(oldest.date)) {
    stops.push(
      stop(
        'oldest',
        `The back of the gallery \u00b7 ${fmt.day(oldest.date)}`,
        `The oldest ${kindWord(oldest)} hanging here: \u201c${oldest.title}\u201d. ${about(oldest)}`,
        oldest.date,
      ),
    );
  }

  const first = data.entries.at(-1)!;
  if (data.entries.length > week.length) {
    stops.push(
      stop(
        'archive',
        'Further back',
        `The list under the gallery goes back ${data.entries.length} days, to ${fmt.day(first.date)}. Every picture before that, all the way to 1995, is in NASA\u2019s own archive, linked at the bottom of the page.`,
        null,
      ),
    );
  }
  // A feed with a single day still gets a tour of four stops.
  if (stops.length < 3) {
    const words = wordCount(latest.explanation);
    const links = linkCount(latest.explanation);
    stops.push(
      stop(
        'words',
        'The words beside it',
        `Every picture comes with an explanation written by a professional astronomer. This one runs to ${fmt.count(words)} words, with ${links === 1 ? '1 link' : `${fmt.count(links)} links`} to follow, and it is in the panel in full.`,
        latest.date,
      ),
    );
  }
  stops.push(
    stop(
      'handoff',
      'Your turn',
      week.length === 1
        ? 'Tap the picture to read what it shows, and tap it again to see it larger. Drag to look around.'
        : 'Drag to look around, or use the timeline to walk through the week. Tap a picture to read what it shows, and tap it again to see it larger.',
      null,
    ),
  );
  return stops;
}
