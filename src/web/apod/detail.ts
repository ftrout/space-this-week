// The detail card: one day's picture, who made it, four numbers that place it,
// and NASA's explanation in full.
import { creditText, daysApart, isVideo, linkCount, wordCount } from '../../shared/apod.ts';
import { apodSeries, REFERENCE } from '../../shared/compare.ts';
import type { ApodEntry } from '../../shared/types.ts';
import { explainer } from '../lib/chrome.ts';
import { h } from '../lib/dom.ts';
import {
  formatCalendarDay,
  formatCalendarLong,
  formatCalendarMonthDay,
  formatDay,
  formatTime,
  relativeTime,
  zoneName,
} from '../lib/time.ts';
import { creditLine, explanationBlock, mediaBlock, sourceLinks } from './media.ts';

export interface ApodDetailContext {
  nowMs: number;
  /** NASA's day for the newest picture we have. */
  latestDate: string;
  /** Place in the gallery, 0 for the newest; null for a day older than the gallery. */
  galleryIndex: number | null;
  galleryCount: number;
  onEnlarge: () => void;
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const count = new Intl.NumberFormat();

function stat(
  label: string,
  value: string,
  unit: string,
  also: string | null,
  compare: string,
): HTMLElement {
  return h(
    'div',
    { class: 'stat' },
    h('dt', null, label),
    h(
      'dd',
      { class: 'stat__value' },
      value,
      unit && ' ',
      unit && h('span', { class: 'stat__unit' }, unit),
    ),
    also && h('dd', { class: 'stat__also' }, also),
    h('dd', { class: 'stat__compare' }, compare),
  );
}

export function renderApodDetail(el: HTMLElement, entry: ApodEntry, ctx: ApodDetailContext): void {
  const latest = entry.date === ctx.latestDate;
  const kind = isVideo(entry) ? 'Video' : 'Picture';
  const back = daysApart(entry.date, ctx.latestDate);
  const series = apodSeries(entry.date);
  const words = wordCount(entry.explanation);
  const links = linkCount(entry.explanation);
  const i = ctx.galleryIndex;

  el.replaceChildren(
    h(
      'article',
      { class: 'detail', 'aria-labelledby': 'detail-name', 'data-date': entry.date },
      h(
        'header',
        { class: 'detail__head' },
        h(
          'div',
          null,
          h('p', { class: 'eyebrow' }, `${kind} for ${formatCalendarDay(entry.date)}`),
          h('h2', { class: 'detail__name', id: 'detail-name', tabindex: -1 }, entry.title),
        ),
        h(
          'div',
          { class: 'tags' },
          latest && h('span', { class: 'tag tag--select' }, 'Latest'),
          isVideo(entry) && h('span', { class: 'tag' }, 'Video'),
        ),
      ),
      mediaBlock(entry, {
        sizes: '(min-width: 960px) 360px, 92vw',
        onEnlarge: entry.media === 'picture' ? ctx.onEnlarge : null,
      }),
      creditLine(entry),
      h(
        'dl',
        { class: 'stats' },
        stat(
          'Posted',
          formatTime(entry.publishedAt),
          zoneName(entry.publishedAt),
          formatDay(entry.publishedAt),
          `${capital(relativeTime(entry.publishedAt, ctx.nowMs))}. NASA files it under ${formatCalendarMonthDay(entry.date)}`,
        ),
        stat(
          'Day of the series',
          `about ${count.format(series.dayNumber)}`,
          '',
          `counting from ${formatCalendarLong(REFERENCE.apodFirstDay.value)}`,
          series.text,
        ),
        i === null
          ? stat(
              'Before the latest',
              String(back),
              back === 1 ? 'day' : 'days',
              null,
              'Older than the gallery\u2019s week, so it is shown here and not in the 3D view',
            )
          : stat(
              'In the gallery',
              String(i + 1),
              `of ${ctx.galleryCount}`,
              null,
              i === 0
                ? 'The newest: it hangs in front'
                : `${back} ${back === 1 ? 'day' : 'days'} older than the newest, so ${i === 1 ? 'one place' : `${i} places`} behind it`,
            ),
        stat(
          'Explanation',
          String(words),
          words === 1 ? 'word' : 'words',
          links === 1 ? '1 link' : `${links} links`,
          'Written by a professional astronomer. Each link goes to a source they chose',
        ),
      ),
      explanationBlock(entry, 'detail-explanation'),
      entry.alt &&
        h(
          'details',
          { class: 'explain' },
          h(
            'summary',
            null,
            `What the ${isVideo(entry) ? 'still frame' : 'picture'} shows, in words`,
          ),
          h(
            'div',
            { class: 'explain__body' },
            h('p', null, entry.alt),
            h('p', { class: 'muted' }, 'NASA\u2019s own description.'),
          ),
        ),
      h(
        'div',
        null,
        explainer(
          {
            term: 'Whose picture is this?',
            body: `Credit for this one goes to ${creditText(entry)}. NASA\u2019s own images are in the public domain, but many pictures of the day belong to the photographers and observatories credited, so ask the owner before reusing one.`,
            source: 'https://science.nasa.gov/apod/apod-about',
          },
          'Can I use this picture?',
        ),
      ),
      sourceLinks(entry),
    ),
  );
}
