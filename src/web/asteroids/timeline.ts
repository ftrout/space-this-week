// The timeline pill: scrub with the slider (mouse, touch or arrow keys) or
// press play to watch the week unfold.
import { MS_PER_DAY } from '../../shared/constants.ts';
import { byId, h } from '../lib/dom.ts';
import { formatDateTime, formatDayNumber, formatWeekdayShort } from '../lib/time.ts';

/** Slider resolution. */
const STEP_MS = 10 * 60_000;
/** How long playing the whole window takes. */
const PLAY_DURATION_MS = 42_000;

export interface Timeline {
  setTime(ms: number): void;
  pause(): void;
  readonly playing: boolean;
}

export function createTimeline(o: {
  startMs: number;
  endMs: number;
  timeMs: number;
  nowMs: number;
  onTime: (ms: number) => void;
  onPlayChange?: (playing: boolean) => void;
}): Timeline {
  const scrub = byId<HTMLInputElement>('scrub');
  const play = byId<HTMLButtonElement>('play');
  const clock = byId('clock');
  const now = byId<HTMLButtonElement>('now');
  const days = byId('timeline-days');

  let time = o.timeMs;
  let playing = false;
  let raf = 0;
  let last = 0;
  const clamp = (ms: number) => Math.min(o.endMs, Math.max(o.startMs, ms));
  const nowInWindow = o.nowMs >= o.startMs && o.nowMs <= o.endMs;

  scrub.min = String(o.startMs);
  scrub.max = String(o.endMs);
  scrub.step = String(STEP_MS);
  now.hidden = !nowInWindow;

  // One label per day, centred on local noon of each UTC day slot.
  const count = Math.round((o.endMs - o.startMs) / MS_PER_DAY);
  days.replaceChildren(
    ...Array.from({ length: count }, (_, i) => {
      const noon = o.startMs + (i + 0.5) * MS_PER_DAY;
      return h(
        'span',
        null,
        formatWeekdayShort(noon),
        h('span', { class: 'timeline__date' }, ` ${formatDayNumber(noon)}`),
      );
    }),
  );

  function show(): void {
    scrub.value = String(time);
    scrub.style.setProperty('--progress', `${((time - o.startMs) / (o.endMs - o.startMs)) * 100}%`);
    const text = formatDateTime(time);
    scrub.setAttribute('aria-valuetext', text);
    clock.textContent = text;
  }

  function set(ms: number, notify: boolean): void {
    time = clamp(ms);
    show();
    if (notify) o.onTime(time);
  }

  function setPlaying(on: boolean): void {
    if (on === playing) return;
    playing = on;
    play.setAttribute('aria-pressed', String(on));
    play.setAttribute('aria-label', on ? 'Pause' : 'Play the week');
    cancelAnimationFrame(raf);
    if (on) {
      if (time >= o.endMs) set(o.startMs, true);
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
    o.onPlayChange?.(on);
  }

  // requestAnimationFrame stops in hidden tabs, so playback pauses with it.
  function tick(t: number): void {
    const dt = Math.min(100, t - last);
    last = t;
    set(time + (dt / PLAY_DURATION_MS) * (o.endMs - o.startMs), true);
    if (time >= o.endMs) setPlaying(false);
    else raf = requestAnimationFrame(tick);
  }

  scrub.addEventListener('input', () => {
    setPlaying(false);
    set(Number(scrub.value), true);
  });
  play.addEventListener('click', () => setPlaying(!playing));
  now.addEventListener('click', () => {
    setPlaying(false);
    set(Date.now(), true);
  });

  show();
  return {
    setTime: (ms) => set(ms, false),
    pause: () => setPlaying(false),
    get playing() {
      return playing;
    },
  };
}
