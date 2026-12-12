// The guided-tour card: one caption at a time, with Back / Next / Skip,
// arrow keys, Escape, and swipe. It never advances on its own.
import type { TourStop } from '../../shared/tour.ts';
import { byId, h } from './dom.ts';

export interface TourUi {
  start(focus: boolean): void;
  readonly active: boolean;
}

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
  // earlier one still listens to the same buttons, so nothing here may act
  // unless this tour is the one on screen.
  const forward = (): void => {
    if (index < 0) return;
    if (index === last) end();
    else show(index + 1);
  };
  const backward = (): void => {
    if (index > 0) show(index - 1);
  };

  next.addEventListener('click', forward);
  back.addEventListener('click', backward);
  skip.addEventListener('click', end);

  // Arrow keys work while focus is on the page or in the card, so they do
  // not fight the timeline slider or the 3D view, which use arrows too.
  document.addEventListener('keydown', (e) => {
    if (index < 0) return;
    if (e.key === 'Escape') {
      end();
      return;
    }
    const target = e.target as HTMLElement;
    if (target !== document.body && !card.contains(target)) return;
    if (e.key === 'ArrowRight') forward();
    else if (e.key === 'ArrowLeft' && index > 0) backward();
  });

  // Swipe left for next, right for back.
  let startX = 0;
  let startY = 0;
  card.addEventListener('pointerdown', (e) => {
    startX = e.clientX;
    startY = e.clientY;
  });
  card.addEventListener('pointerup', (e) => {
    const dx = e.clientX - startX;
    if (Math.abs(dx) < 48 || Math.abs(dx) < 2 * Math.abs(e.clientY - startY)) return;
    if (dx < 0) forward();
    else if (index > 0) backward();
  });

  return {
    start(focus) {
      card.hidden = false;
      show(0);
      if (focus) next.focus();
    },
    get active() {
      return index >= 0;
    },
  };
}
