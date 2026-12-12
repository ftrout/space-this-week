// The full-size view: one picture (or video) as large as the screen allows,
// with its credit and NASA's explanation underneath. A native <dialog>, so
// Escape closes it and focus returns to where it came from.
import type { ApodEntry } from '../../shared/types.ts';
import { byId, h } from '../lib/dom.ts';
import { formatCalendarDay } from '../lib/time.ts';
import { creditLine, explanationBlock, mediaBlock, sourceLinks } from './media.ts';

export interface Viewer {
  open(entry: ApodEntry): void;
}

export function createViewer(): Viewer {
  const dialog = byId<HTMLDialogElement>('viewer');
  const body = byId('viewer-body');
  const close = byId<HTMLButtonElement>('viewer-close');

  close.addEventListener('click', () => dialog.close());
  // A press on the dark surround, outside the content, closes it too.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  // Emptying it stops a playing video and frees the picture.
  dialog.addEventListener('close', () => body.replaceChildren());

  return {
    open(entry) {
      body.replaceChildren(
        h('p', { class: 'eyebrow' }, formatCalendarDay(entry.date)),
        h('h2', { class: 'viewer__title', id: 'viewer-title' }, entry.title),
        mediaBlock(entry, { sizes: '100vw', onEnlarge: null }),
        creditLine(entry),
        explanationBlock(entry, 'viewer-explanation'),
        sourceLinks(entry),
      );
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      dialog.scrollTop = 0;
    },
  };
}
