// Entry point for /asteroids. Order matters for speed: headline and list
// first (they only need the JSON), then the 3D scene, then the tour.
import '../styles/index.css';
import '../styles/feature.css';
import '../styles/panel.css';
import '../styles/asteroids.css';

import { GLOSSARY } from '../../shared/glossary.ts';
import { asteroidHeadline } from '../../shared/headline.ts';
import { findSuperlatives } from '../../shared/superlatives.ts';
import { buildAsteroidTour } from '../../shared/tour.ts';
import type { AsteroidsData, Flyby } from '../../shared/types.ts';
import { formatDistance, formatSize, formatSpeed, quantityText } from '../../shared/units.ts';
import { loadFeature } from '../lib/api.ts';
import {
  bindSegmented,
  bindUnits,
  explainer,
  linkRepo,
  renderCredits,
  renderFreshness,
} from '../lib/chrome.ts';
import { PICTURE_CREDITS } from '../lib/site.ts';
import { byId } from '../lib/dom.ts';
import { getUnits, markTourSeen, prefersReducedMotion, setUnits, tourSeen } from '../lib/prefs.ts';
import { formatDateTime, formatWeekday, zoneName } from '../lib/time.ts';
import { createTimeline, dayTicks } from '../lib/timeline.ts';
import { createTourUi } from '../lib/tour-ui.ts';
import { afterPaint, hasWebGL } from '../lib/webgl.ts';
import { liveLine, renderDetail } from './detail.ts';
import { markSelected, renderList, sortFlybys, type SortKey } from './list.ts';
import type { SceneApi } from './scene.ts';
import { renderStrip } from './strip.ts';

const FEATURE = 'asteroids';
const WIDE = matchMedia('(min-width: 960px)');

/** The `id` query, or null when it is missing or empty. */
function idFromAddress(): string | null {
  const id = new URLSearchParams(location.search).get('id');
  return id ? id : null;
}

/**
 * Keep the selected asteroid in the address so the visit can be shared.
 * Other query flags such as `no3d` stay as they are. `replaceState` avoids
 * filling the back button with every click.
 */
function writeIdToAddress(id: string | null): void {
  const url = new URL(location.href);
  if (id) url.searchParams.set('id', id);
  else url.searchParams.delete('id');
  const next = `${url.pathname}${url.search}${url.hash}`;
  const current = `${location.pathname}${location.search}${location.hash}`;
  if (next !== current) history.replaceState(history.state, '', next);
}

function showNoData(): void {
  document.documentElement.classList.add('no-data');
  byId('headline').textContent = 'This week’s flyby data has not arrived yet.';
  byId('freshness').textContent = '';
  byId('timezone-note').textContent =
    'Our server refreshes from NASA/JPL every few hours. Please check back shortly.';
  for (const el of document.querySelectorAll<HTMLElement>('.scene, .timeline, .panel'))
    el.hidden = true;
}

async function start(): Promise<void> {
  linkRepo();
  const loaded = await loadFeature<AsteroidsData>('/api/asteroids');
  if (!loaded.payload) return showNoData();

  const envelope = loaded.payload;
  const data = envelope.data;
  const flybys = data.flybys;
  const byFlybyId = new Map<string, Flyby>(flybys.map((f) => [f.id, f]));
  const superlatives = findSuperlatives(flybys);
  const nowMs = Date.now();
  const startMs = Date.parse(data.windowStart);
  const endMs = Date.parse(data.windowEnd);
  const reducedMotion = prefersReducedMotion();

  const state = {
    units: getUnits(),
    sort: 'time' as SortKey,
    selectedId: null as string | null,
    timeMs: Math.min(endMs, Math.max(startMs, nowMs)),
  };
  let scene: SceneApi | null = null;

  const listEl = byId('flyby-list');
  const detailEl = byId('detail');
  const status = byId('status');
  const selected = (): Flyby | null =>
    state.selectedId ? (byFlybyId.get(state.selectedId) ?? null) : null;

  // --- Text that only needs the data: on screen before any 3D loads ---------
  byId('headline').textContent = asteroidHeadline(data);
  byId('timezone-note').textContent = `Times are shown in your time zone (${zoneName()}).`;
  byId('flybys-title').textContent =
    flybys.length === 1 ? 'This week’s flyby' : `This week’s ${flybys.length} flybys`;
  renderFreshness(
    byId('freshness'),
    { ...envelope, fromDevice: loaded.from === 'device', provider: 'NASA/JPL' },
    nowMs,
  );
  renderCredits(byId('credits'), envelope.source, [
    PICTURE_CREDITS.earth,
    PICTURE_CREDITS.milkyWay,
  ]);
  byId('glossary').replaceChildren(
    explainer(GLOSSARY.lunarDistance, 'What is a Moon distance (LD)?'),
    explainer(GLOSSARY.logScale, 'Why a log scale?'),
    explainer(GLOSSARY.potentiallyHazardous, 'What does “potentially hazardous” mean?'),
    explainer(GLOSSARY.illustrativeDirection),
  );

  // --- Rendering --------------------------------------------------------------
  const drawList = (): void =>
    renderList(listEl, sortFlybys(flybys, state.sort), {
      units: state.units,
      selectedId: state.selectedId,
      superlatives,
      onSelect: (id) => select(id, 'list'),
    });
  const drawDetail = (): void =>
    renderDetail(detailEl, selected(), {
      units: state.units,
      superlatives,
      nowMs,
      timeMs: state.timeMs,
      onClose: () => {
        const id = state.selectedId;
        select(null, 'close');
        // Put keyboard focus back where the visitor came from.
        if (id) listEl.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)?.focus();
      },
    });
  const drawFallback = (): void => {
    if (!scene) renderStrip(byId('scene-fallback'), flybys, state.selectedId);
  };

  function select(id: string | null, from: 'list' | 'scene' | 'tour' | 'close' | 'load'): void {
    state.selectedId = id;
    writeIdToAddress(id);
    markSelected(listEl, id);
    drawDetail();
    scene?.setSelected(id);
    if (document.documentElement.classList.contains('no-webgl')) drawFallback();
    const f = selected();
    status.textContent = f ? `Selected ${f.name}.` : '';
    if (!f) return;
    if (from === 'list') {
      scene?.stopAutoRotate();
      // Move focus to the detail so keyboard and screen-reader users land on it.
      byId('detail-name').focus({ preventScroll: WIDE.matches });
      // A wide screen's panel scrolls by itself: bring the detail to the top of it.
      if (WIDE.matches) {
        detailEl.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
      }
    } else if ((from === 'scene' || from === 'load') && !WIDE.matches) {
      // On a phone the detail sits below the scene: bring it into view.
      detailEl.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  }

  function setTime(ms: number): void {
    state.timeMs = ms;
    scene?.setTime(ms);
    const f = selected();
    const live = f && document.getElementById('detail-live');
    if (f && live) live.textContent = liveLine(f, ms, state.units);
  }

  const timeline = createTimeline({
    min: startMs,
    max: endMs,
    step: 10 * 60_000,
    value: state.timeMs,
    playDurationMs: 42_000,
    playLabel: 'Play the week',
    groupLabel: 'Timeline of the next 7 days',
    ticks: dayTicks(startMs, endMs),
    clock: formatDateTime,
    jump: nowMs >= startMs && nowMs <= endMs ? { label: 'Now', value: () => Date.now() } : null,
    onChange: setTime,
    onPlayChange: (playing) => playing && scene?.stopAutoRotate(),
  });

  bindUnits(byId('units'), state.units, (units) => {
    state.units = units;
    setUnits(units);
    drawList();
    drawDetail();
    tour = makeTour();
  });
  bindSegmented<SortKey>(byId('sort'), state.sort, (sort) => {
    state.sort = sort;
    drawList();
  });

  drawList();
  drawDetail();

  // A shared link names one flyby. Unknown ids are ignored: this week's list
  // is the only set we can show, and a stale share should still open the page.
  const linkedId = idFromAddress();
  const linked = linkedId !== null && byFlybyId.has(linkedId) ? linkedId : null;
  if (linked) select(linked, 'load');

  // --- Guided tour ------------------------------------------------------------
  const tourButton = byId<HTMLButtonElement>('tour-start');
  const makeTour = () =>
    createTourUi({
      stops: buildAsteroidTour(data, {
        distance: (km) => quantityText(formatDistance(km, state.units)),
        size: (min, max) => quantityText(formatSize(min, max, state.units)),
        speed: (kms) => quantityText(formatSpeed(kms, state.units)),
        weekday: formatWeekday,
      }),
      onStop: (stop) => {
        timeline.pause();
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
        document.documentElement.classList.remove('is-touring');
        markTourSeen(FEATURE);
        tourButton.textContent = 'Replay the tour';
      },
    });
  /** What the current tour stop looks at; undefined when no tour is running. */
  let tourFocus: string | null | undefined;
  let tour = makeTour();
  const startTour = (focus: boolean): void => {
    document.documentElement.classList.add('is-touring');
    tour.start(focus);
  };
  if (flybys.length > 0) {
    tourButton.hidden = false;
    tourButton.textContent = tourSeen(FEATURE) ? 'Replay the tour' : 'Take the tour';
    tourButton.addEventListener('click', () => startTour(true));
  }

  // First visit: open the tour, unless the visitor asked for reduced motion
  // or arrived on a link to one asteroid. It starts before the 3D view has
  // loaded: words first, picture right behind.
  if (flybys.length > 0 && !tourSeen(FEATURE) && !reducedMotion && !linked) startTour(false);

  // --- 3D scene, or the 2D view when WebGL is missing -------------------------
  const sceneEl = byId('scene');
  if (hasWebGL()) {
    try {
      // Headline, list and tour card reach the screen before any 3D work.
      await afterPaint();
      const { createAsteroidScene } = await import('./scene.ts');
      await afterPaint();
      scene = createAsteroidScene({
        container: sceneEl,
        labels: byId('scene-labels'),
        data,
        timeMs: state.timeMs,
        interactive: true,
        reducedMotion,
        // On wide screens the panel floats over the right edge of the scene.
        insetRight: () => (WIDE.matches ? byId('flybys').closest('.panel')!.clientWidth + 16 : 0),
        // On a phone the headline (or tour card) overlays the top of the scene.
        insetTop: () => (WIDE.matches ? 0 : sceneEl.clientHeight * 0.36),
        onPick: (id) => select(id, 'scene'),
      });
      scene.setSelected(state.selectedId);
      // Catch up with a tour that moved on while the scene was loading.
      if (tourFocus !== undefined) scene.flyTo(tourFocus, true);
    } catch (err) {
      console.warn('3D view unavailable, showing the 2D view instead.', err);
      scene = null;
    }
  }
  if (!scene) {
    document.documentElement.classList.add('no-webgl');
    sceneEl.removeAttribute('tabindex');
    drawFallback();
  }
}

void start();
