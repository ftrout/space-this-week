// The 2D view, for browsers without WebGL (or with ?no3d): the same week of
// pictures as a row to swipe through, newest first.
import { apodImageUrl, isVideo } from '../../shared/apod.ts';
import type { ApodEntry } from '../../shared/types.ts';
import { h } from '../lib/dom.ts';
import { formatCalendarDay } from '../lib/time.ts';
import { altText } from './media.ts';

export function renderStrip(
  el: HTMLElement,
  week: ApodEntry[],
  selected: string,
  onSelect: (date: string) => void,
): void {
  const items = week.map((entry, i) => {
    const img = h('img', {
      src: apodImageUrl(entry.imageUrl, 400),
      alt: altText(entry),
      loading: i === 0 ? 'eager' : 'lazy',
      decoding: 'async',
      crossorigin: 'anonymous',
      referrerpolicy: 'no-referrer',
    });
    img.addEventListener('error', () => img.removeAttribute('src'), { once: true });
    const button = h(
      'button',
      {
        class: 'strip__item',
        type: 'button',
        'data-id': entry.date,
        'aria-pressed': String(entry.date === selected),
      },
      img,
      h(
        'span',
        { class: 'strip__caption' },
        h(
          'span',
          { class: 'mono' },
          `${i === 0 ? 'Latest \u00b7 ' : ''}${formatCalendarDay(entry.date)}`,
        ),
        isVideo(entry) && ' \u00b7 video',
        h('span', { class: 'strip__title' }, entry.title),
      ),
    );
    button.addEventListener('click', () => onSelect(entry.date));
    return h('li', null, button);
  });
  el.replaceChildren(
    h('ul', { class: 'strip', 'aria-label': 'The last week of pictures, newest first' }, ...items),
  );
}

/** Mark the chosen picture and bring it into view in the row. */
export function markStrip(el: HTMLElement, selected: string, smooth: boolean): void {
  for (const button of el.querySelectorAll<HTMLElement>('.strip__item')) {
    const on = button.dataset['id'] === selected;
    button.setAttribute('aria-pressed', String(on));
    if (on) {
      const row = button.closest<HTMLElement>('.strip');
      // Scroll the row only, never the page.
      row?.scrollTo({
        left: button.offsetLeft - (row.clientWidth - button.offsetWidth) / 2,
        behavior: smooth ? 'smooth' : 'auto',
      });
    }
  }
}
