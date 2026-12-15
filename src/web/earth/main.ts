// Entry point for /earth. Order matters for speed: headline and list first
// (they only need the JSON), then the tour card, then the 3D globe.
import '../styles/index.css';
import '../styles/feature.css';
import '../styles/panel.css';
import '../styles/earth.css';

import { MS_PER_DAY } from '../../shared/constants.ts';
import { buildEarthTour } from '../../shared/earth-tour.ts';
import {
  CATEGORY_LABEL,
  CATEGORY_ORDER,
  countByCategory,
  earthHeadline,
  eventTitle,
  findEarthSuperlatives,
  firesAreUsOnly,
} from '../../shared/earth.ts';
import { GLOSSARY } from '../../shared/glossary.ts';
import type { EarthEvent, EarthEventsData, EarthPhotosData } from '../../shared/types.ts';
import {
  formatArea,
  formatDistance,
  formatKm,
  formatWind,
  quantityText,
} from '../../shared/units.ts';
import { loadFeature } from '../lib/api.ts';
import {
  bindSegmented,
  bindUnits,
  disableOption,
  explainer,
  linkRepo,
  renderCredits,
  renderFreshness,
} from '../lib/chrome.ts';
import { PICTURE_CREDITS } from '../lib/site.ts';
import { byId, h } from '../lib/dom.ts';
import { getUnits, markTourSeen, prefersReducedMotion, setUnits, tourSeen } from '../lib/prefs.ts';
import {
  formatDateTime,
  formatMonthDay,
  formatMonthYear,
  formatTime,
  zoneName,
} from '../lib/time.ts';
import { createTimeline, type TimelineMode } from '../lib/timeline.ts';
import { createTourUi } from '../lib/tour-ui.ts';
import { afterPaint, hasWebGL } from '../lib/webgl.ts';
import { liveLine, renderEventDetail, renderPhotoDetail } from './detail.ts';
import { eventIcon } from './icons.ts';
import { markSelected, renderEventList, type Filter } from './list.ts';
import { createPhotoView } from './photo.ts';
import type { EarthSceneApi } from './scene.ts';

const FEATURE = 'earth';
const WIDE = matchMedia('(min-width: 960px)');
/** Clear space between the headline and the top of the globe, in CSS pixels. */
const HEADLINE_GAP = 12;
/** The view's name while it shows the photo; it is described by the photo's own text. */
const PHOTO_LABEL = 'The latest photo of Earth from NASA’s EPIC camera';
type View = 'globe' | 'photo';

function showNoData(): void {
  document.documentElement.classList.add('no-data');
  byId('headline').textContent = 'The list of natural events has not arrived yet.';
  byId('freshness').textContent = '';
  byId('timezone-note').textContent =
    'Our server refreshes from NASA every few hours. Please check back shortly.';
  for (const el of document.querySelectorAll<HTMLElement>('.scene, .viewbar, .timeline, .panel'))
    el.hidden = true;
}

/** The key under the globe: one entry per symbol. */
function renderLegend(el: HTMLElement, events: EarthEvent[]): void {
  const key = (icon: SVGSVGElement, text: string, hazard = false): HTMLElement =>
    h(
      'span',
      {
        class: hazard
          ? 'scene__key scene__key--icon scene__key--hazard'
          : 'scene__key scene__key--icon',
      },
      icon,
      text,
    );
  const c = countByCategory(events);
  const planned = events.some((e) => e.category === 'wildfire' && e.planned);
  el.replaceChildren(
    ...[
      c.storm > 0 && key(eventIcon('storm'), 'storm'),
      c.volcano > 0 && key(eventIcon('volcano'), 'volcano'),
      c.iceberg > 0 && key(eventIcon('iceberg'), 'iceberg'),
      c.wildfire > 0 && key(eventIcon('wildfire'), 'fire'),
      planned && key(eventIcon('planned'), 'planned burn'),
      h('span', null, 'Brighter side: daytime now'),
    ].filter((node): node is HTMLElement => !!node),
  );
}

async function start(): Promise<void> {
  linkRepo();
  const [loaded, loadedPhotos] = await Promise.all([
    loadFeature<EarthEventsData>('/api/earth/events'),
    loadFeature<EarthPhotosData>('/api/earth/photos'),
  ]);
  if (!loaded.payload) return showNoData();

  const envelope = loaded.payload;
  const data = envelope.data;
  const events = data.events;
  const byEventId = new Map<string, EarthEvent>(events.map((e) => [e.id, e]));
  const photos = loadedPhotos.payload?.data.photos ?? [];
  const superlatives = findEarthSuperlatives(events);
  const counts = countByCategory(events);
  const usOnly = counts.wildfire > 0 && firesAreUsOnly(events);
  const nowMs = Date.now();
  const startMs = Date.parse(data.windowStart);
  const endMs = Date.parse(data.windowEnd);
  const reducedMotion = prefersReducedMotion();
  const root = document.documentElement;

  const state = {
    units: getUnits(),
    filter: 'all' as Filter,
    selectedId: null as string | null,
    timeMs: endMs,
    view: 'globe' as View,
    frame: Math.max(0, photos.length - 1),
  };
  let scene: EarthSceneApi | null = null;

  const listEl = byId('event-list');
  const detailEl = byId('detail');
  const status = byId('status');
  const viewEl = byId('view');
  const selected = (): EarthEvent | null =>
    state.selectedId ? (byEventId.get(state.selectedId) ?? null) : null;

  // --- Text that only needs the data: on screen before any 3D loads ---------
  byId('headline').textContent = earthHeadline(data);
  byId('timezone-note').textContent = `Times are shown in your time zone (${zoneName()}).`;
  byId('events-title').textContent =
    events.length === 1 ? '1 open event' : `${events.length} open events`;
  renderFreshness(
    byId('freshness'),
    { ...envelope, fromDevice: loaded.from === 'device', provider: 'NASA' },
    nowMs,
  );
  renderCredits(
    byId('credits'),
    [
      ...envelope.source,
      ...(loadedPhotos.payload?.source ?? []),
      {
        name: 'Natural Earth',
        url: 'https://www.naturalearthdata.com/',
        credit: 'land outlines, public domain',
      },
    ],
    [PICTURE_CREDITS.earth, PICTURE_CREDITS.milkyWay],
  );
  renderLegend(byId('legend'), events);
  byId('glossary').replaceChildren(
    explainer(GLOSSARY.globeReal),
    explainer(GLOSSARY.openEvent, 'What is an open event?'),
    ...(usOnly ? [explainer(GLOSSARY.fireCoverage)] : []),
    ...(counts.storm > 0
      ? [explainer(GLOSSARY.stormScale, 'What do the hurricane categories mean?')]
      : []),
    ...(photos.length > 0 ? [explainer(GLOSSARY.epicPhoto)] : []),
  );
  const listNote = byId('list-note');
  const drawListNote = (): void => {
    const fires = state.filter === 'all' || state.filter === 'wildfire';
    listNote.hidden = !(usOnly && fires);
    listNote.textContent = 'Fires are listed for the United States only.';
  };

  // --- Rendering --------------------------------------------------------------
  const drawList = (): void => {
    renderEventList(listEl, events, {
      units: state.units,
      filter: state.filter,
      selectedId: state.selectedId,
      superlatives,
      onSelect: (id) => select(id, 'list'),
    });
    drawListNote();
  };
  const photoSource = loadedPhotos.payload?.source[0];
  const drawDetail = (): void => {
    const photo = photos[state.frame];
    if (state.view === 'photo' && photo && loadedPhotos.payload) {
      renderPhotoDetail(detailEl, photo, {
        units: state.units,
        nowMs,
        index: state.frame,
        count: photos.length,
        freshness: { ...loadedPhotos.payload, fromDevice: loadedPhotos.from === 'device' },
        source: photoSource,
      });
      return;
    }
    renderEventDetail(
      detailEl,
      selected(),
      {
        units: state.units,
        superlatives,
        nowMs,
        timeMs: state.timeMs,
        globe: !root.classList.contains('no-webgl'),
        firesUsOnly: usOnly,
        onClose: () => {
          const id = state.selectedId;
          select(null, 'close');
          // Put keyboard focus back where the visitor came from, or, when the
          // filter has hidden that row, on the list's first row or the globe.
          const row = id
            ? listEl.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)
            : null;
          (row ?? listEl.querySelector<HTMLElement>('[data-id]') ?? byId('scene')).focus();
        },
      },
      envelope.source[0],
    );
  };
  const drawFallback = async (): Promise<void> => {
    if (scene) return;
    // The map outlines are only downloaded when the 3D globe cannot be shown.
    const { renderFlatMap } = await import('./map.ts');
    const shown = events.filter((e) => state.filter === 'all' || state.filter === e.category);
    renderFlatMap(byId('scene-fallback'), shown, state.selectedId);
  };

  function select(id: string | null, from: 'list' | 'scene' | 'tour' | 'close'): void {
    state.selectedId = id;
    // An event lives on the globe: picking one leaves the photo.
    if (id && state.view === 'photo') setView('globe');
    markSelected(listEl, id);
    drawDetail();
    scene?.setSelected(id);
    if (root.classList.contains('no-webgl')) void drawFallback();
    const e = selected();
    status.textContent = e ? `Selected ${eventTitle(e)}.` : '';
    if (!e) return;
    if (from === 'list') {
      scene?.flyTo(id);
      // Move focus to the detail so keyboard and screen-reader users land on it.
      byId('detail-name').focus({ preventScroll: WIDE.matches });
      // A wide screen's panel scrolls by itself: bring the detail to the top of it.
      if (WIDE.matches) {
        detailEl.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
      }
    } else if (from === 'scene' && !WIDE.matches) {
      // On a phone the detail sits below the scene: bring it into view.
      detailEl.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  }

  function setTime(ms: number): void {
    state.timeMs = ms;
    scene?.setTime(ms);
    const e = selected();
    const live = e && document.getElementById('detail-live');
    if (e && live) live.textContent = liveLine(e, ms, state.units);
  }

  // --- The photo ----------------------------------------------------------------
  const photoView = photos.length > 0 ? createPhotoView(photos, nowMs) : null;
  function setFrame(index: number): void {
    state.frame = index;
    photoView?.show(index);
    drawDetail();
  }

  // --- Timeline: 30 days of events, or the photo frames ---------------------------
  const TICK_DAYS = 5;
  const globeMode = (): TimelineMode => ({
    min: startMs,
    max: endMs,
    step: 3_600_000,
    value: state.timeMs,
    playDurationMs: 36_000,
    playLabel: 'Play the last 30 days',
    groupLabel: 'Timeline of the last 30 days',
    ticks: Array.from(
      { length: Math.round((endMs - startMs) / (TICK_DAYS * MS_PER_DAY)) },
      (_, i) => formatMonthDay(startMs + (i + 0.5) * TICK_DAYS * MS_PER_DAY),
    ),
    clock: formatDateTime,
    jump: { label: 'Latest', value: () => endMs },
    onChange: setTime,
    onPlayChange: (playing) => playing && scene?.stopAutoRotate(),
  });
  const photoMode = (): TimelineMode => ({
    min: 0,
    max: photos.length - 1,
    step: 1,
    value: state.frame,
    discrete: true,
    playDurationMs: photos.length * 600,
    playLabel: 'Play the photos',
    groupLabel: `The ${photos.length} most recent photos`,
    // First and last frame; short enough to sit side by side on a phone.
    ticks: (photos.length > 1 ? [photos[0]!, photos.at(-1)!] : [photos[0]!]).map(
      (p) => `${formatMonthDay(p.takenAt)} ${formatTime(p.takenAt)}`,
    ),
    clock: (i) => `${formatDateTime(photos[i]!.takenAt)} · ${i + 1} of ${photos.length}`,
    jump: { label: 'Latest', value: () => photos.length - 1 },
    onChange: setFrame,
    onPlayChange: (playing) => playing && photoView?.preloadAll(),
  });
  const timeline = createTimeline(globeMode());

  // --- Live globe / Latest photo ---------------------------------------------------
  if (!photoView) disableOption(viewEl, 'photo', 'No photo has arrived yet');
  const globeLabel = byId('scene').getAttribute('aria-label')!;
  function setView(view: View): void {
    if (view === 'photo' && !photoView) view = 'globe';
    if (view === state.view) return;
    state.view = view;
    root.classList.toggle('view-photo', view === 'photo');
    for (const input of viewEl.querySelectorAll<HTMLInputElement>('input')) {
      input.checked = input.value === view;
    }
    scene?.setActive(view === 'globe');
    // The view's name and description follow what it shows.
    const sceneBox = byId('scene');
    sceneBox.setAttribute('aria-label', view === 'photo' ? PHOTO_LABEL : globeLabel);
    sceneBox.setAttribute('aria-describedby', view === 'photo' ? 'photo-img' : 'scene-description');
    if (view === 'photo') {
      timeline.use(photoMode());
      photoView!.show(state.frame);
      status.textContent = 'Showing the latest photo of Earth.';
    } else {
      timeline.use(globeMode());
      status.textContent = 'Showing the globe.';
    }
    drawDetail();
  }
  bindSegmented<View>(viewEl, state.view, setView);

  // --- Filter and units ---------------------------------------------------------------
  const filterEl = byId('filter');
  const option = (value: Filter, text: string): HTMLLabelElement =>
    h('label', null, h('input', { type: 'radio', name: 'filter', value }), text);
  filterEl.replaceChildren(
    option('all', 'All'),
    ...CATEGORY_ORDER.filter((c) => counts[c] > 0).map((c) =>
      option(c, CATEGORY_LABEL[c].many.replace('Severe storms', 'Storms')),
    ),
  );
  bindSegmented<Filter>(filterEl, state.filter, (filter) => {
    state.filter = filter;
    scene?.setFilter(filter === 'all' ? null : filter);
    drawList();
    if (root.classList.contains('no-webgl')) void drawFallback();
  });
  bindUnits(byId('units'), state.units, (units) => {
    state.units = units;
    setUnits(units);
    drawList();
    drawDetail();
    tour = makeTour();
  });

  drawList();
  drawDetail();

  const sceneEl = byId('scene');
  const hero = document.querySelector<HTMLElement>('.hero')!;
  const headlineEl = byId('headline');

  // --- Guided tour ------------------------------------------------------------------------
  const tourButton = byId<HTMLButtonElement>('tour-start');
  const makeTour = () =>
    createTourUi({
      stops: buildEarthTour(
        data,
        photos.at(-1) ?? null,
        {
          area: (km2) => quantityText(formatArea(km2, state.units)),
          wind: (kmh) => quantityText(formatWind(kmh, state.units)),
          distance: (km) => quantityText(formatKm(km, state.units)),
          farDistance: (km) => quantityText(formatDistance(km, state.units)),
          day: formatMonthDay,
          month: formatMonthYear,
        },
        nowMs,
      ),
      onStop: (stop) => {
        timeline.pause();
        if (stop.view === 'photo') {
          state.frame = photos.length - 1;
          select(null, 'tour');
          setView('photo');
          tourFocus = undefined;
          return;
        }
        setView('globe');
        if (stop.timeMs !== null) {
          timeline.set(stop.timeMs);
          setTime(stop.timeMs);
        }
        select(stop.focusId, 'tour');
        tourFocus = stop.focusId;
        scene?.flyTo(stop.focusId);
      },
      onEnd: () => {
        tourFocus = undefined;
        root.classList.remove('is-touring');
        markTourSeen(FEATURE);
        tourButton.textContent = 'Replay the tour';
      },
    });
  /** What the current tour stop looks at; undefined when no tour is running. */
  let tourFocus: string | null | undefined;
  let tour = makeTour();
  const startTour = (focus: boolean): void => {
    root.classList.add('is-touring');
    tour.start(focus);
  };
  // With no events there is nothing to tour (NASA's list can be empty).
  if (events.length > 0) {
    tourButton.hidden = false;
    tourButton.textContent = tourSeen(FEATURE) ? 'Replay the tour' : 'Take the tour';
    tourButton.addEventListener('click', () => startTour(true));

    // First visit: open the tour, unless the visitor asked for reduced motion.
    // It starts before the 3D view has loaded: words first, picture right behind.
    if (!tourSeen(FEATURE) && !reducedMotion) startTour(false);
  }

  // --- Keep the photo clear of the words that float over the scene -----------------------
  const tourCard = byId('tour');
  const measureOverlap = (): void => {
    const top = sceneEl.getBoundingClientRect().top;
    // On a phone the tour card takes the headline's place at the top of the scene.
    const cover = !WIDE.matches && !tourCard.hidden ? tourCard : hero;
    const overlap = Math.max(0, cover.getBoundingClientRect().bottom - top);
    root.style.setProperty('--text-overlap', `${Math.round(overlap)}px`);
  };
  const overlapObserver = new ResizeObserver(measureOverlap);
  overlapObserver.observe(hero);
  overlapObserver.observe(tourCard);
  overlapObserver.observe(sceneEl);

  // --- 3D globe, or the flat map when WebGL is missing ---------------------------------------
  if (hasWebGL()) {
    try {
      // Headline, list and tour card reach the screen before any 3D work.
      await afterPaint();
      const { createEarthScene } = await import('./scene.ts');
      await afterPaint();
      scene = createEarthScene({
        container: sceneEl,
        labels: byId('scene-labels'),
        events,
        timeMs: state.timeMs,
        reducedMotion,
        // On wide screens the panel floats over the right edge of the scene.
        insetRight: () => (WIDE.matches ? byId('events').closest('.panel')!.clientWidth + 16 : 0),
        // The globe is fitted to what the headline and the controls leave free, so
        // bright cloud never sits behind the headline. On a wide screen the small
        // print under the headline may overlap the globe: it sits on its own plate.
        insetTop: () =>
          WIDE.matches
            ? headlineEl.getBoundingClientRect().bottom -
              sceneEl.getBoundingClientRect().top +
              HEADLINE_GAP
            : sceneEl.clientHeight * 0.4,
        insetBottom: () =>
          WIDE.matches
            ? window.innerHeight - viewEl.getBoundingClientRect().top
            : byId('legend').offsetHeight + 16,
        refitWhen: [headlineEl],
        onPick: (id) => select(id, 'scene'),
      });
      scene.setSelected(state.selectedId);
      scene.setFilter(state.filter === 'all' ? null : state.filter);
      scene.setActive(state.view === 'globe');
      // Catch up with a tour that moved on while the scene was loading.
      if (tourFocus !== undefined) scene.flyTo(tourFocus, true);
    } catch (err) {
      console.warn('3D globe unavailable, showing the flat map instead.', err);
      scene = null;
    }
  }
  if (!scene) {
    root.classList.add('no-webgl');
    sceneEl.removeAttribute('tabindex');
    drawDetail();
    void drawFallback();
  }
}

void start();
