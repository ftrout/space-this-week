// Entry point for /apod. Order matters for speed: headline, the picture in
// the panel and the list first (they only need the JSON), then the tour card,
// then the 3D gallery, and only after its first frame the pictures in it.
import '../styles/index.css';
import '../styles/feature.css';
import '../styles/panel.css';
import '../styles/apod.css';

import { buildApodTour } from '../../shared/apod-tour.ts';
import { apodHeadline, apodIsLate, galleryWeek, isVideo } from '../../shared/apod.ts';
import { GLOSSARY } from '../../shared/glossary.ts';
import type { ApodData, ApodEntry } from '../../shared/types.ts';
import { loadFeature } from '../lib/api.ts';
import { explainer, linkRepo, renderCredits, renderFreshness } from '../lib/chrome.ts';
import { PICTURE_CREDITS } from '../lib/site.ts';
import { byId, h } from '../lib/dom.ts';
import { markTourSeen, prefersReducedMotion, tourSeen } from '../lib/prefs.ts';
import {
  formatCalendarDay,
  formatCalendarDayNumber,
  formatCalendarLong,
  formatCalendarMonthDay,
  formatCalendarWeekday,
  formatCalendarWeekdayShort,
  formatDateTime,
  relativeTime,
  zoneName,
} from '../lib/time.ts';
import { createTimeline } from '../lib/timeline.ts';
import { createTourUi } from '../lib/tour-ui.ts';
import { afterPaint, hasWebGL } from '../lib/webgl.ts';
import { renderApodDetail } from './detail.ts';
import { markSelected, renderArchiveList } from './list.ts';
import type { GalleryApi } from './scene.ts';
import { markStrip, renderStrip } from './strip.ts';
import { createViewer } from './viewer.ts';

const FEATURE = 'apod';
const WIDE = matchMedia('(min-width: 960px)');
/** How long each picture stays up while the week plays. */
const SLIDE_MS = 4000;
type From = 'list' | 'scene' | 'timeline' | 'tour' | 'strip';

function showNoData(): void {
  document.documentElement.classList.add('no-data');
  byId('headline').textContent = 'The picture of the day has not arrived yet.';
  byId('freshness').textContent = '';
  byId('posted-note').replaceChildren(
    'Our server checks NASA every two hours. Please check back shortly, or ',
    h(
      'a',
      { href: 'https://science.nasa.gov/apod/', rel: 'noopener' },
      'see it on NASA\u2019s site',
    ),
    '.',
  );
  for (const el of document.querySelectorAll<HTMLElement>('.scene, .timeline, .panel'))
    el.hidden = true;
}

async function start(): Promise<void> {
  linkRepo();
  const loaded = await loadFeature<ApodData>('/api/apod');
  const first = loaded.payload?.data.entries[0];
  if (!loaded.payload || !first) return showNoData();

  const envelope = loaded.payload;
  const data = envelope.data;
  const entries = data.entries;
  const week = galleryWeek(data);
  const byDate = new Map<string, ApodEntry>(entries.map((e) => [e.date, e]));
  const placeInWeek = new Map<string, number>(week.map((e, i) => [e.date, i]));
  const nowMs = Date.now();
  const reducedMotion = prefersReducedMotion();
  const root = document.documentElement;
  const count = new Intl.NumberFormat();

  const state = {
    selected: first.date,
    /** True when the camera is on the selected picture, not on the whole week. */
    close: false,
  };
  let scene: GalleryApi | null = null;

  const listEl = byId('archive-list');
  const detailEl = byId('detail');
  const status = byId('status');
  const fallback = byId('scene-fallback');
  const wholeWeek = byId<HTMLButtonElement>('whole-week');
  const selected = (): ApodEntry => byDate.get(state.selected) ?? first;
  const viewer = createViewer();

  // --- Text that only needs the data: on screen before any 3D loads ---------
  byId('headline').textContent = apodHeadline(data);
  renderFreshness(
    byId('freshness'),
    { ...envelope, fromDevice: loaded.from === 'device', provider: 'NASA' },
    nowMs,
  );
  const posted = h(
    'time',
    { datetime: first.publishedAt },
    `${formatDateTime(first.publishedAt)} ${zoneName(first.publishedAt)}`,
  );
  byId('posted-note').replaceChildren(
    ...(apodIsLate(data, nowMs)
      ? [
          'NASA usually posts a new one every day, but the latest we have was posted ',
          posted,
          ` (${relativeTime(first.publishedAt, nowMs)}).`,
        ]
      : ['The latest was posted ', posted, '. A new one arrives each day.']),
  );
  byId('archive').hidden = false;
  byId('panel-footer').hidden = false;
  byId('archive-title').textContent =
    entries.length === 1 ? 'The latest day' : `The last ${entries.length} days`;
  byId('list-note').textContent =
    entries.length > week.length
      ? `The newest ${week.length} hang in the gallery. Pick any day to see its picture and read about it.`
      : 'Pick a day to see its picture and read about it.';
  renderCredits(byId('credits'), envelope.source, [PICTURE_CREDITS.milkyWay]);
  byId('legend').replaceChildren(
    ...(week.length > 1
      ? [
          h('span', null, 'Newest in front, each one behind a day older.'),
          h('span', null, 'A gallery, not a map of the sky.'),
        ]
      : [h('span', null, 'A gallery, not a map of the sky.')]),
  );
  byId('scene-description').textContent =
    `A gallery of the ${week.length === 1 ? 'latest picture' : `${week.length} most recent pictures`}, hanging one behind another with the newest in front: ` +
    week
      .map((e) => `${formatCalendarMonthDay(e.date)}, ${e.title}${isVideo(e) ? ' (a video)' : ''}`)
      .join('; ') +
    '. Each is described in the list of days below. With this gallery focused, the arrow keys turn the view and plus and minus zoom. Page Up or [ brings a newer picture close, Page Down or ] brings an older one, and Enter opens the picture in front full size.';
  byId('glossary').replaceChildren(
    explainer(GLOSSARY.apod, 'What is the Astronomy Picture of the Day?'),
    explainer(GLOSSARY.apodRights),
    explainer(GLOSSARY.galleryReal),
  );

  // --- Rendering --------------------------------------------------------------
  const drawDetail = (): void => {
    const entry = selected();
    renderApodDetail(detailEl, entry, {
      nowMs,
      latestDate: first.date,
      galleryIndex: placeInWeek.get(entry.date) ?? null,
      galleryCount: week.length,
      onEnlarge: () => enlarge(entry),
    });
  };
  /** The full-size viewer. Playing stops first: it redraws the panel, and the
   * viewer must give focus back to a button that is still there. */
  const enlarge = (entry: ApodEntry): void => {
    timeline.pause();
    viewer.open(entry);
  };
  const noScene = (): boolean => root.classList.contains('no-webgl');

  /** The camera's view: one picture close up, or the whole week for null. */
  function look(date: string | null, instant?: boolean): void {
    const inWeek = date !== null && placeInWeek.has(date);
    state.close = inWeek;
    scene?.flyTo(inWeek ? date : null, instant);
    wholeWeek.disabled = !inWeek;
  }

  function select(date: string, from: From): void {
    const entry = byDate.get(date);
    if (!entry) return;
    if (date !== state.selected) {
      state.selected = date;
      drawDetail();
      markSelected(listEl, date);
    }
    const place = placeInWeek.get(date);
    scene?.setSelected(place === undefined ? null : date);
    if (place !== undefined && from !== 'timeline') timeline.set(week.length - 1 - place);
    look(date);
    if (noScene()) markStrip(fallback, date, !reducedMotion);
    status.textContent = `Showing \u201c${entry.title}\u201d, ${formatCalendarDay(date)}.`;
    if (from === 'list' || from === 'strip') {
      // Move focus to the detail so keyboard and screen-reader users land on it.
      byId('detail-name').focus({ preventScroll: WIDE.matches });
      // A wide screen's panel scrolls by itself: bring the detail to the top of it.
      if (WIDE.matches) {
        detailEl.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
      }
    }
  }

  renderArchiveList(listEl, entries, {
    selected: state.selected,
    galleryCount: week.length,
    onSelect: (date) => select(date, 'list'),
  });
  drawDetail();

  // --- Timeline: the week, oldest on the left ----------------------------------
  const last = week.length - 1;
  const dayAt = (value: number): ApodEntry => week[last - value] ?? first;
  const timeline = createTimeline({
    min: 0,
    max: last,
    step: 1,
    value: last,
    discrete: true,
    playDurationMs: Math.max(1, last) * SLIDE_MS,
    playLabel: 'Play the week, oldest to newest',
    groupLabel:
      week.length === 1 ? 'The latest picture' : `The last ${week.length} days of pictures`,
    ticks: week
      .slice()
      .reverse()
      .map((e) =>
        h(
          'span',
          null,
          formatCalendarWeekdayShort(e.date),
          h('span', { class: 'timeline__date' }, ` ${formatCalendarDayNumber(e.date)}`),
        ),
      ),
    clock: (value) => `${formatCalendarDay(dayAt(value).date)} · ${value + 1} of ${week.length}`,
    jump: { label: 'Latest', value: () => last },
    onChange: (value) => select(dayAt(value).date, 'timeline'),
  });

  wholeWeek.hidden = week.length < 2;
  wholeWeek.disabled = true;
  wholeWeek.addEventListener('click', () => {
    timeline.pause();
    look(null);
    status.textContent = 'Showing the whole week.';
  });

  const sceneEl = byId('scene');
  const hero = document.querySelector<HTMLElement>('.hero')!;
  const tourCard = byId('tour');

  // --- Guided tour ------------------------------------------------------------
  const tourButton = byId<HTMLButtonElement>('tour-start');
  /** What the current tour stop looks at; undefined when no tour is running. */
  let tourFocus: string | null | undefined;
  const tour = createTourUi({
    stops: buildApodTour(data, {
      day: formatCalendarMonthDay,
      weekday: formatCalendarWeekday,
      longDate: formatCalendarLong,
      count: (n) => count.format(n),
    }),
    onStop: (stop) => {
      timeline.pause();
      tourFocus = stop.focusId;
      if (stop.focusId) select(stop.focusId, 'tour');
      else look(null);
    },
    onEnd: () => {
      tourFocus = undefined;
      root.classList.remove('is-touring');
      markTourSeen(FEATURE);
      tourButton.textContent = 'Replay the tour';
    },
  });
  const startTour = (focus: boolean): void => {
    root.classList.add('is-touring');
    tour.start(focus);
  };
  tourButton.hidden = false;
  tourButton.textContent = tourSeen(FEATURE) ? 'Replay the tour' : 'Take the tour';
  tourButton.addEventListener('click', () => startTour(true));

  // First visit: open the tour, unless the visitor asked for reduced motion.
  if (!tourSeen(FEATURE) && !reducedMotion) startTour(false);

  // --- 3D gallery, or the row of pictures when WebGL is missing -----------------
  if (hasWebGL()) {
    try {
      // Headline, picture, list and tour card reach the screen before any 3D work.
      await afterPaint();
      const { createGalleryScene } = await import('./scene.ts');
      await afterPaint();
      const top = (): number => {
        // On a phone the tour card takes the headline's place at the top of the scene.
        const cover = !WIDE.matches && !tourCard.hidden ? tourCard : hero;
        return cover.getBoundingClientRect().bottom - sceneEl.getBoundingClientRect().top + 12;
      };
      const GAP = 12;
      const rightInset = (): number =>
        WIDE.matches ? detailEl.closest('.panel')!.clientWidth + GAP : 0;
      /**
       * On a wide screen the legend, and the tour card while it is open, sit
       * bottom left. The pictures go above the card or beside it, whichever
       * leaves them more room (the fan is about half as wide again as tall).
       */
      const around = (): { left: number; bottom: number } => {
        const legend = byId('legend');
        if (!WIDE.matches) return { left: 0, bottom: legend.offsetHeight + 20 };
        const box = sceneEl.getBoundingClientRect();
        const legendTop = legend.getBoundingClientRect().top;
        const underLegend = box.bottom - legendTop + GAP;
        if (tourCard.hidden) return { left: 0, bottom: underLegend };
        const card = tourCard.getBoundingClientRect();
        const above = { left: 0, bottom: box.bottom - Math.min(legendTop, card.top) + GAP };
        const beside = { left: card.right - box.left + GAP, bottom: underLegend };
        const room = (at: { left: number; bottom: number }): number =>
          Math.min((box.width - rightInset() - at.left) / 1.5, box.height - top() - at.bottom);
        return room(beside) > room(above) ? beside : above;
      };
      scene = createGalleryScene({
        container: sceneEl,
        labels: byId('scene-labels'),
        entries: week,
        labelOf: (entry, i) =>
          `${i === 0 ? 'Latest \u00b7 ' : ''}${formatCalendarWeekdayShort(entry.date)} ${formatCalendarDayNumber(entry.date)}` +
          (isVideo(entry) ? ' \u00b7 video' : ''),
        reducedMotion,
        // On wide screens the panel floats over the right edge of the scene.
        insetRight: rightInset,
        insetLeft: () => around().left,
        // Bright pictures would make the headline unreadable, so they stay below it.
        insetTop: top,
        insetBottom: () => around().bottom,
        keepClear: () => hero.getBoundingClientRect(),
        onPick: (date) => {
          timeline.pause();
          // A second tap on the picture already in front opens it full size.
          if (date === state.selected && state.close) enlarge(selected());
          else select(date, 'scene');
        },
        onStep: (to) => {
          timeline.pause();
          const here = placeInWeek.get(state.selected);
          // An archive day is not in the gallery: any step brings the newest close.
          if (here === undefined) {
            select(week[0]!.date, 'scene');
            return;
          }
          const next = week[to === 'older' ? here + 1 : here - 1];
          if (next) select(next.date, 'scene');
        },
        onOpen: () => {
          timeline.pause();
          // The one in front is the selected gallery picture, or the newest
          // when an older archive day is showing in the panel.
          enlarge(placeInWeek.has(state.selected) ? selected() : (week[0] ?? first));
        },
      });
      scene.setSelected(state.selected);
      // Catch up with a tour, or a choice, made while the scene was loading.
      if (tourFocus !== undefined) scene.flyTo(tourFocus, true);
      else if (state.close) scene.flyTo(state.selected, true);
      const refit = new ResizeObserver(() => scene?.refit());
      refit.observe(hero);
      refit.observe(tourCard);
      WIDE.addEventListener('change', () => scene?.refit());
    } catch (err) {
      console.warn('3D gallery unavailable, showing the row of pictures instead.', err);
      scene = null;
    }
  }
  if (!scene) {
    root.classList.add('no-webgl');
    sceneEl.removeAttribute('tabindex');
    wholeWeek.hidden = true;
    renderStrip(fallback, week, state.selected, (date) => select(date, 'strip'));
  }
}

void start();
