// The guided-tour card: one caption at a time, with Back / Next / Skip,
// arrow keys, Escape, and swipe. It never advances on its own.
import type { TourStop } from '../../shared/tour.ts';
import { byId, h } from './dom.ts';

export interface TourUi {
  start(focus: boolean): void;
  readonly active: boolean;
}

/** The tour built last; a new one takes over from it. */
let current: { retire(): number } | null = null;

/** Keys typed into these belong to them, Escape included. */
const typing = (el: HTMLElement): boolean =>
  el.isContentEditable ||
  el instanceof HTMLTextAreaElement ||
  el instanceof HTMLSelectElement ||
  (el instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'range'].includes(el.type));

export function createTourUi(o: {
  stops: TourStop[];
  onStop: (stop: TourStop) => void;
  onEnd: () => void;
}): TourUi {
  const card = byId('tour');
  const label = byId('tour-label');
  const caption = byId('tour-caption');
  const dots = byId('tour-dots');
  const skip = byId<HTMLButtonElement>('tour-skip');
  const back = byId<HTMLButtonElement>('tour-back');
  const next = byId<HTMLButtonElement>('tour-next');

  let index = -1;
  const last = o.stops.length - 1;
  dots.replaceChildren(...o.stops.map(() => h('span')));

  function show(i: number): void {
    index = Math.min(last, Math.max(0, i));
    const stop = o.stops[index]!;
    label.textContent = `${stop.label} · ${index + 1} of ${o.stops.length}`;
    caption.textContent = stop.caption;
    [...dots.children].forEach((dot, n) => dot.toggleAttribute('data-on', n === index));
    // A disabled button loses focus to the page; hand it to Next first.
    if (index === 0 && document.activeElement === back) next.focus();
    back.disabled = index === 0;
    back.style.visibility = index === 0 ? 'hidden' : '';
    next.textContent = index === last ? 'Explore' : 'Next';
    skip.hidden = index === last;
    o.onStop(stop);
  }

  function end(): void {
    if (index < 0) return;
    const hadFocus = card.contains(document.activeElement);
    index = -1;
    card.hidden = true;
    o.onEnd();
    if (hadFocus) byId('tour-start').focus();
  }

  // A page builds a new tour when its captions change (units, place). The
  // earlier one stops listening, and if it was on screen this one carries on
  // from the same stop with the new captions. Nothing here acts unless this
  // tour is the one on screen.
  const listeners = new AbortController();
  const { signal } = listeners;
  const forward = (): void => {
    if (index < 0) return;
    if (index === last) end();
    else show(index + 1);
  };
  const backward = (): void => {
    if (index > 0) show(index - 1);
  };

  next.addEventListener('click', forward, { signal });
  back.addEventListener('click', backward, { signal });
  skip.addEventListener('click', end, { signal });

  // Arrow keys work while focus is on the page or in the card, so they do
  // not fight the timeline slider or the 3D view, which use arrows too.
  // Escape works from anywhere except a text field or an open dialog, which
  // use it themselves.
  document.addEventListener(
    'keydown',
    (e) => {
      if (index < 0 || e.defaultPrevented) return;
      const target = e.target as HTMLElement;
      if (e.key === 'Escape') {
        if (!typing(target) && !document.querySelector('dialog[open]')) end();
        return;
      }
      if (target !== document.body && !card.contains(target)) return;
      if (e.key === 'ArrowRight') forward();
      else if (e.key === 'ArrowLeft' && index > 0) backward();
    },
    { signal },
  );

  // Swipe left for next, right for back.
  let startX = 0;
  let startY = 0;
  card.addEventListener(
    'pointerdown',
    (e) => {
      startX = e.clientX;
      startY = e.clientY;
    },
    { signal },
  );
  card.addEventListener(
    'pointerup',
    (e) => {
      const dx = e.clientX - startX;
      if (Math.abs(dx) < 48 || Math.abs(dx) < 2 * Math.abs(e.clientY - startY)) return;
      if (dx < 0) forward();
      else if (index > 0) backward();
    },
    { signal },
  );

  const showing = current?.retire() ?? -1;
  current = {
    retire() {
      listeners.abort();
      const at = index;
      index = -1;
      return at;
    },
  };
  if (showing >= 0) show(showing);

  return {
    start(focus) {
      if (o.stops.length === 0) return;
      card.hidden = false;
      show(0);
      if (focus) next.focus();
    },
    get active() {
      return index >= 0;
    },
  };
}
