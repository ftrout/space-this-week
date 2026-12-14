// The timeline pill: scrub with the slider (mouse, touch or arrow keys) or
// press play. One pill per page; a page with more than one view (the Earth
// page's globe and photo) swaps what it controls with `use`.
import { MS_PER_DAY } from '../../shared/constants.ts';
import { byId, h } from './dom.ts';
import { formatDayNumber, formatWeekdayShort } from './time.ts';

export interface TimelineMode {
  min: number;
  max: number;
  step: number;
  value: number;
  /** Move in whole steps while playing (photo frames) instead of smoothly. */
  discrete?: boolean;
  /** How long playing from one end to the other takes. */
  playDurationMs: number;
  /** Accessible name of the play button, e.g. "Play the week". */
  playLabel: string;
  /** Accessible name of the whole control. */
  groupLabel: string;
  /** Equal-width labels under the slider, left to right. */
  ticks: (Node | string)[];
  /** The readout for a value, also announced by screen readers. */
  clock: (value: number) => string;
  /** The small button that jumps to "now" or "latest"; null hides it. */
  jump: { label: string; value: () => number } | null;
  onChange: (value: number) => void;
  onPlayChange?: (playing: boolean) => void;
}

export interface Timeline {
  /** Move the slider without calling `onChange`. */
  set(value: number): void;
  pause(): void;
  /** Stop playing and control something else. */
  use(mode: TimelineMode): void;
  readonly playing: boolean;
}

/** One label per day between two moments: "Sat 12". */
export function dayTicks(startMs: number, endMs: number): Node[] {
  const count = Math.round((endMs - startMs) / MS_PER_DAY);
  return Array.from({ length: count }, (_, i) => {
    const noon = startMs + (i + 0.5) * MS_PER_DAY;
    return h(
      'span',
      null,
      formatWeekdayShort(noon),
      h('span', { class: 'timeline__date' }, ` ${formatDayNumber(noon)}`),
    );
  });
}

export function createTimeline(initial: TimelineMode): Timeline {
  const group = byId('scrub').closest<HTMLElement>('.timeline')!;
  const scrub = byId<HTMLInputElement>('scrub');
  const play = byId<HTMLButtonElement>('play');
  // The slider's value text already says the time; the readout is marked
  // aria-live="off" in the page so playing does not announce every frame.
  const clock = byId('clock');
  const jump = byId<HTMLButtonElement>('now');
  const ticks = byId('timeline-days');

  let o = initial;
  /** Position while playing; fractional even when the slider moves in steps. */
  let position = 0;
  let value = 0;
  let playing = false;
  let raf = 0;
  let last = 0;
  const clamp = (v: number) => Math.min(o.max, Math.max(o.min, v));
  const snap = (v: number) => (o.discrete ? o.min + Math.round((v - o.min) / o.step) * o.step : v);

  function show(): void {
    scrub.value = String(value);
    const span = o.max - o.min;
    scrub.style.setProperty('--progress', `${span > 0 ? ((value - o.min) / span) * 100 : 100}%`);
    const text = o.clock(value);
    scrub.setAttribute('aria-valuetext', text);
    clock.textContent = text;
  }

  function set(next: number, notify: boolean): void {
    position = clamp(next);
    const snapped = snap(position);
    if (snapped === value && notify) return;
    value = snapped;
    show();
    if (notify) o.onChange(value);
  }

  function setPlaying(on: boolean): void {
    if (on === playing) return;
    playing = on;
    // A toggle button: its name stays "Play the week" and pressed says it is
    // playing ("Pause, pressed" read as nonsense).
    play.setAttribute('aria-pressed', String(on));
    cancelAnimationFrame(raf);
    if (on) {
      if (value >= o.max) set(o.min, true);
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
    o.onPlayChange?.(on);
  }

  // requestAnimationFrame stops in hidden tabs, so playback pauses with it.
  function tick(t: number): void {
    const dt = Math.min(100, t - last);
    last = t;
    set(position + (dt / o.playDurationMs) * (o.max - o.min), true);
    if (position >= o.max) setPlaying(false);
    else raf = requestAnimationFrame(tick);
  }

  function use(mode: TimelineMode): void {
    setPlaying(false);
    o = mode;
    group.setAttribute('aria-label', o.groupLabel);
    scrub.min = String(o.min);
    scrub.max = String(o.max);
    scrub.step = String(o.step);
    scrub.disabled = o.max <= o.min;
    play.disabled = o.max <= o.min;
    play.setAttribute('aria-label', o.playLabel);
    jump.hidden = !o.jump;
    if (o.jump) jump.textContent = o.jump.label;
    ticks.replaceChildren(
      ...o.ticks.map((t) => h('span', null, h('span', { class: 'timeline__tick' }, t))),
    );
    thin();
    position = clamp(o.value);
    value = snap(position);
    show();
  }

  /**
   * Shows every label when they fit, else every second, third and so on, so a
   * phone never shows "SatSunMon". The cells stay, so the day lines stay too.
   * Each label is centred on its cell, nudged inwards at the ends of the track.
   */
  function thin(): void {
    const cells = [...ticks.children] as HTMLElement[];
    const labels = cells.map((c) => c.firstElementChild as HTMLElement);
    for (const l of labels) l.style.translate = '';
    const box = ticks.getBoundingClientRect();
    if (box.width === 0) return; // not laid out yet; the observer calls again
    const gap = parseFloat(getComputedStyle(ticks).fontSize) / 2;
    const spans = cells.map((c, i) => {
      const r = c.getBoundingClientRect();
      const width = labels[i]!.getBoundingClientRect().width;
      const centre = r.left - box.left + r.width / 2;
      const from = Math.min(box.width - width, Math.max(0, centre - width / 2));
      return { from, to: from + width, shift: from - (centre - width / 2) };
    });
    const fits = (step: number) =>
      spans.every((s, i) => i < step || i % step || s.from - spans[i - step]!.to >= gap);
    let step = 1;
    while (step < cells.length && !fits(step)) step += 1;
    cells.forEach((c, i) => c.toggleAttribute('data-hide', i % step !== 0));
    labels.forEach((l, i) => {
      if (spans[i]!.shift) l.style.translate = `${spans[i]!.shift}px 0`;
    });
  }
  new ResizeObserver(() => thin()).observe(ticks);

  scrub.addEventListener('input', () => {
    setPlaying(false);
    set(Number(scrub.value), true);
  });
  play.addEventListener('click', () => setPlaying(!playing));
  jump.addEventListener('click', () => {
    setPlaying(false);
    if (o.jump) set(o.jump.value(), true);
  });

  use(initial);
  return {
    set: (v) => set(v, false),
    pause: () => setPlaying(false),
    use,
    get playing() {
      return playing;
    },
  };
}
