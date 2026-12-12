// Every day the feed carries, newest first: the keyboard path to any picture,
// and the only way to the days older than the gallery's week.
import { apodImageUrl, creditText, isVideo } from '../../shared/apod.ts';
import type { ApodEntry } from '../../shared/types.ts';
import { h } from '../lib/dom.ts';
import { formatCalendarMonthDay } from '../lib/time.ts';

export interface ArchiveListContext {
  selected: string;
  /** How many of the newest days hang in the gallery. */
  galleryCount: number;
  onSelect: (date: string) => void;
}

function row(entry: ApodEntry, ctx: ArchiveListContext): HTMLLIElement {
  const thumb = h('img', {
    class: 'entry__thumb',
    src: apodImageUrl(entry.imageUrl, 400),
    alt: '',
    loading: 'lazy',
    decoding: 'async',
    crossorigin: 'anonymous',
    referrerpolicy: 'no-referrer',
  });
  // A thumbnail that will not load leaves its dark square; the title says the rest.
  thumb.addEventListener('error', () => thumb.removeAttribute('src'), { once: true });
  const button = h(
    'button',
    {
      class: 'entry entry--thumb',
      type: 'button',
      'data-id': entry.date,
      'aria-pressed': String(entry.date === ctx.selected),
    },
    thumb,
    h('span', { class: 'entry__name' }, entry.title),
    h('span', { class: 'entry__figure' }, formatCalendarMonthDay(entry.date)),
    h('span', { class: 'entry__meta' }, isVideo(entry) && 'Video \u00b7 ', creditText(entry)),
  );
  button.addEventListener('click', () => ctx.onSelect(entry.date));
  return h('li', null, button);
}

export function renderArchiveList(
  el: HTMLElement,
  entries: ApodEntry[],
  ctx: ArchiveListContext,
): void {
  const older = entries.length > ctx.galleryCount;
  const group = (text: string): HTMLLIElement[] =>
    older ? [h('li', { class: 'listing__group' }, text)] : [];
  el.replaceChildren(
    ...group('In the gallery'),
    ...entries.slice(0, ctx.galleryCount).map((e) => row(e, ctx)),
    ...group('Earlier'),
    ...entries.slice(ctx.galleryCount).map((e) => row(e, ctx)),
  );
}

export function markSelected(el: HTMLElement, date: string): void {
  for (const button of el.querySelectorAll<HTMLElement>('.entry')) {
    button.setAttribute('aria-pressed', String(button.dataset['id'] === date));
  }
}
