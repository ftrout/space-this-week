// Entry point for /space-weather. Order matters for speed: the headline, the
// aurora answer and the lists first (they only need the JSON), then the tour
// card, then the 3D scene.
import '../styles/index.css';
import '../styles/feature.css';
import '../styles/panel.css';
import '../styles/space-weather.css';

import {
  AURORA_ANSWER,
  AURORA_CAVEAT,
  auroraOutlook,
  auroraReason,
  type AuroraOutlook,
} from '../../shared/aurora.ts';
import {
  canDraw,
  eruptionDistanceAu,
  eruptionTimeAtAu,
  SHOWN_AT_AU,
} from '../../shared/cme-motion.ts';
import { geomagneticStorm } from '../../shared/compare.ts';
import { KP_WINDOW_MS, MS_PER_DAY } from '../../shared/constants.ts';
import type { LatLon } from '../../shared/geo.ts';
import { GLOSSARY } from '../../shared/glossary.ts';
import { customPlace } from '../../shared/places.ts';
import { buildSpaceTour } from '../../shared/space-tour.ts';
import {
  findSpaceSuperlatives,
  formatKp,
  kpWords,
  latestMeasured,
  reachesEarth,
  readingAt,
  spaceWeatherHeadline,
} from '../../shared/space-weather.ts';
import type { CmeData, Eruption, KpData } from '../../shared/types.ts';
import { formatKm, formatSpeed, quantityText } from '../../shared/units.ts';
import { loadFeature } from '../lib/api.ts';
import {
  bindSegmented,
  bindUnits,
  explainer,
  linkRepo,
  renderCredits,
  renderFreshness,
  type Freshness,
} from '../lib/chrome.ts';
import { byId, h } from '../lib/dom.ts';
import { getUnits, markTourSeen, prefersReducedMotion, setUnits, tourSeen } from '../lib/prefs.ts';
import {
  formatDateTime,
  formatMonthDay,
  formatWeekday,
  relativeTime,
  zoneName,
} from '../lib/time.ts';
import { createTimeline, dayTicks, type TimelineMode } from '../lib/timeline.ts';
import { createTourUi } from '../lib/tour-ui.ts';
import { afterPaint, hasWebGL } from '../lib/webgl.ts';
import { moveChartCursor, renderKpChart } from './chart.ts';
import { liveLine, renderEruptionDetail } from './detail.ts';
import { markSelected, renderEruptionList } from './list.ts';
import {
  deviceZone,
  findPlace,
  guessedPlace,
  initialPlace,
  nameForSpot,
  placeLabel,
  placeOptions,
  savePlace,
  type PlaceChoice,
} from './place.ts';
import type { SpaceSceneApi, SpaceView } from './scene.ts';

const FEATURE = 'space-weather';
const WIDE = matchMedia('(min-width: 960px)');
const STEP_MS = 10 * 60_000;
/** The Sun view's timeline runs this far past now, to show what is on its way. */
const AHEAD_DAYS = 3;
/** The aurora view's timeline starts this far back. */
const AURORA_BACK_DAYS = 3;

function showNoData(): void {
  document.documentElement.classList.add('no-data');
  byId('headline').textContent = 'Space weather data has not arrived yet.';
  byId('freshness').textContent = '';
  byId('timezone-note').textContent =
    'Our server refreshes from NOAA every hour and from NASA every two. Please check back shortly.';
  for (const el of document.querySelectorAll<HTMLElement>('.scene, .viewbar, .timeline, .panel'))
    el.hidden = true;
}

/**
 * "9 PM to 12 AM" for a 3-hour window, or "21:00 to 00:00" where clocks run
 * to 24, in a place's own time zone where we know it.
 */
function windowFormatter(zone: string | null): (startMs: number) => string {
  const make = (options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat => {
    try {
      return new Intl.DateTimeFormat(undefined, zone ? { ...options, timeZone: zone } : options);
    } catch {
      return new Intl.DateTimeFormat(undefined, options);
    }
  };
  let hour = make({ hour: 'numeric' });
  // A bare "21" does not read as a time.
  if (!hour.resolvedOptions().hour12) hour = make({ hour: '2-digit', minute: '2-digit' });
  return (startMs) => `${hour.format(startMs)} to ${hour.format(startMs + KP_WINDOW_MS)}`;
}

async function start(): Promise<void> {
  linkRepo();
  const [loadedKp, loadedCme] = await Promise.all([
    loadFeature<KpData>('/api/space-weather/kp'),
    loadFeature<CmeData>('/api/space-weather/eruptions'),
  ]);
  if (!loadedKp.payload && !loadedCme.payload) return showNoData();

  const kp = loadedKp.payload?.data ?? null;
  const cme = loadedCme.payload?.data ?? null;
  const readings = kp?.readings ?? [];
  const eruptions = cme?.eruptions ?? [];
  const byEruptionId = new Map<string, Eruption>(eruptions.map((e) => [e.id, e]));
  const superlatives = findSpaceSuperlatives(eruptions);
  const nowMs = Date.now();
  const reducedMotion = prefersReducedMotion();
  const root = document.documentElement;
  const measuredNow = kp ? latestMeasured(readings) : null;

  // --- Timelines: each view has its own span ------------------------------------
  const sunStart = cme ? Date.parse(cme.windowStart) : nowMs - 7 * MS_PER_DAY;
  const sunEnd =
    sunStart + Math.ceil((nowMs + AHEAD_DAYS * MS_PER_DAY - sunStart) / MS_PER_DAY) * MS_PER_DAY;
  const firstReading = readings[0] ? Date.parse(readings[0].at) : nowMs;
  // Whole days in the visitor's time zone, so the day names under the slider line up.
  const localMidnight = (ms: number): number => new Date(ms).setHours(0, 0, 0, 0);
  const auroraStart = Math.max(firstReading, localMidnight(nowMs - AURORA_BACK_DAYS * MS_PER_DAY));
  const lastReadingEnd = readings.length ? Date.parse(readings.at(-1)!.at) + KP_WINDOW_MS : nowMs;
  // The forecast's last part-day is left off, unless that would cut into tonight.
  const auroraEnd =
    localMidnight(lastReadingEnd) > nowMs + MS_PER_DAY / 2
      ? localMidnight(lastReadingEnd)
      : lastReadingEnd - STEP_MS;
  const clamp = (ms: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, ms));

  const state = {
    units: getUnits(),
    view: (cme ? 'sun' : 'aurora') as SpaceView,
    selectedId: null as string | null,
    sunMs: clamp(nowMs, sunStart, sunEnd),
    auroraMs: clamp(nowMs, auroraStart, auroraEnd),
    choice: initialPlace(),
  };
  let scene: SpaceSceneApi | null = null;
  let outlook: AuroraOutlook | null = null;

  const listEl = byId('eruption-list');
  const detailEl = byId('detail');
  const status = byId('status');
  const viewEl = byId('view');
  const chartEl = byId('kp-chart');
  const fallbackEl = byId('scene-fallback');
  const sceneEl = byId('scene');
  const selected = (): Eruption | null =>
    state.selectedId ? (byEruptionId.get(state.selectedId) ?? null) : null;
  const kpAt = (ms: number): number | null => readingAt(readings, ms)?.kp ?? null;
  const placeName = (): string => state.choice.place.name;
  const speed = (kms: number): string => quantityText(formatSpeed(kms, state.units));
  const shellLabel = (e: Eruption): string =>
    e.speedKms !== null
      ? `${formatMonthDay(e.startAt)} · ${speed(e.speedKms)}`
      : formatMonthDay(e.startAt);

  // --- Text that only needs the data: on screen before any 3D loads ---------
  byId('headline').textContent = spaceWeatherHeadline(kp, cme, nowMs, formatWeekday);
  byId('timezone-note').textContent = `Times are shown in your time zone (${zoneName()}).`;
  const kpFreshness: Freshness | null = loadedKp.payload && {
    ...loadedKp.payload,
    fromDevice: loadedKp.from === 'device',
    provider: 'NOAA',
  };
  const cmeFreshness: Freshness | null = loadedCme.payload && {
    ...loadedCme.payload,
    fromDevice: loadedCme.from === 'device',
    provider: 'NASA',
  };
  {
    // Near the headline: whichever of the two is out of date, else the Kp index.
    const late = (f: Freshness | null): boolean =>
      !!f && (!!f.fromDevice || nowMs > Date.parse(f.staleAfter));
    const lead = late(cmeFreshness) && !late(kpFreshness) ? cmeFreshness : kpFreshness;
    renderFreshness(byId('freshness'), (lead ?? cmeFreshness)!, nowMs);
    if (kpFreshness) renderFreshness(byId('kp-freshness'), kpFreshness, nowMs);
    else {
      byId('kp-freshness').textContent =
        'The Kp index from NOAA has not arrived yet. Our server asks every hour.';
    }
    if (cmeFreshness) renderFreshness(byId('eruptions-freshness'), cmeFreshness, nowMs);
    else {
      byId('eruptions-freshness').textContent =
        'The list of eruptions from NASA has not arrived yet. Our server asks every two hours.';
    }
  }
  renderCredits(byId('credits'), [
    ...(loadedKp.payload?.source ?? []),
    ...(loadedCme.payload?.source ?? []),
    {
      name: 'International Geomagnetic Reference Field',
      url: 'https://www.ncei.noaa.gov/products/international-geomagnetic-reference-field',
      credit: 'IAGA, for magnetic latitude',
    },
    {
      name: 'Natural Earth',
      url: 'https://www.naturalearthdata.com/',
      credit: 'land outlines, public domain',
    },
  ]);
  byId('glossary').replaceChildren(
    ...(cme ? [explainer(GLOSSARY.sunViewReal), explainer(GLOSSARY.cme)] : []),
    ...(kp ? [explainer(GLOSSARY.auroraViewReal)] : []),
  );
  byId('kp-explain').replaceChildren(explainer(GLOSSARY.kp, 'What is the Kp index?'));
  byId('aurora-explain').replaceChildren(
    explainer(GLOSSARY.auroraRule),
    explainer(GLOSSARY.magneticLatitude, 'What is magnetic latitude?'),
  );
  byId('eruptions-title').textContent = !cme
    ? 'Eruptions on the Sun'
    : eruptions.length === 1
      ? '1 eruption in the past 7 days'
      : `${eruptions.length} eruptions in the past 7 days`;
  const undrawn = eruptions.filter((e) => !canDraw(e)).length;
  const listNote = byId('list-note');
  listNote.hidden = !cme || eruptions.length === 0;
  listNote.textContent =
    'Newest first, with the time each was first seen leaving the Sun.' +
    (undrawn > 0
      ? ` ${undrawn === 1 ? 'One has' : `${undrawn} have`} no measured direction, so ${undrawn === 1 ? 'it is' : 'they are'} listed here but not drawn.`
      : '');

  // --- Aurora answer -------------------------------------------------------------
  const placeInput = byId<HTMLInputElement>('place-input');
  const placeNote = byId('place-note');
  const ORIGIN_NOTE: Record<PlaceChoice['origin'], string> = {
    guess:
      'Guessed from your device’s time zone. Change it to anywhere: type a city, or tap the globe in the Aurora tonight view. Nothing about where you are leaves this device.',
    fallback:
      'We could not tell where you are from your device’s time zone, so this starts in Reykjavík. Type a city, or tap the globe in the Aurora tonight view.',
    chosen: 'Your choice is remembered on this device only.',
    device: 'From your device’s location, rounded to about 10 km and kept on this device only.',
  };
  function drawAurora(): void {
    const { place, origin } = state.choice;
    byId('aurora-eyebrow').textContent = `Aurora chance tonight · ${place.name}`;
    placeInput.value = placeLabel(place);
    const reset =
      origin === 'chosen' || origin === 'device'
        ? h('button', { type: 'button', class: 'linklike', id: 'place-reset' }, 'Back to the guess')
        : null;
    reset?.addEventListener('click', () => setPlace(guessedPlace(), 'form'));
    placeNote.replaceChildren(ORIGIN_NOTE[origin], ...(reset ? [' ', reset] : []));
    if (!kp) {
      byId('aurora-title').textContent = 'No answer yet';
      byId('aurora-reason').textContent =
        'The Kp index from NOAA has not arrived yet, and the aurora chance is worked out from it. Please check back shortly.';
      byId('aurora-facts').textContent = '';
      byId('aurora-caveat').textContent = '';
      return;
    }
    outlook = auroraOutlook(place, readings, nowMs);
    const otherZone = place.zone !== null && place.zone !== deviceZone();
    const hours = windowFormatter(otherZone ? place.zone : null);
    byId('aurora-title').textContent = AURORA_ANSWER[outlook.level];
    byId('aurora-title').dataset['level'] = outlook.level;
    byId('aurora-reason').textContent = auroraReason(outlook, place.name, {
      distance: (km) => `about ${quantityText(formatKm(km, state.units))}`,
      window: (ms) => (otherZone ? `${hours(ms)}, ${place.name} time` : hours(ms)),
    });
    const hemisphere = outlook.magLatDeg >= 0 ? 'N' : 'S';
    byId('aurora-facts').replaceChildren(
      h('span', null, `Magnetic latitude ${Math.abs(outlook.magLatDeg).toFixed(1)}° ${hemisphere}`),
      ...(measuredNow ? [h('span', null, `Kp now ${formatKp(measuredNow.kp)}`)] : []),
      h(
        'span',
        null,
        outlook.kpForPossible > 9
          ? 'Out of reach of Kp 9'
          : `Possible from Kp ${outlook.kpForPossible}`,
      ),
    );
    byId('aurora-caveat').textContent = AURORA_CAVEAT;
  }

  // --- Kp index -------------------------------------------------------------------
  function drawKp(): void {
    if (!kp || !measuredNow) {
      byId('kp-now').textContent = '';
      chartEl.replaceChildren();
      return;
    }
    const storm = geomagneticStorm(measuredNow.kp);
    byId('kp-now').replaceChildren(
      h(
        'span',
        { class: storm.level > 0 ? 'kp__value kp__value--storm' : 'kp__value' },
        formatKp(measuredNow.kp),
      ),
      h(
        'span',
        null,
        `Earth’s magnetic field is ${kpWords(measuredNow.kp)}${storm.level > 0 ? ` (${storm.code} on NOAA’s scale of G1 to G5)` : ''}. `,
        `Measured for the 3 hours from ${formatDateTime(measuredNow.at)}, ${relativeTime(measuredNow.at, nowMs)}. The scale runs from 0 to 9.`,
      ),
    );
    renderKpChart(chartEl, readings, {
      nowMs,
      needKp: outlook && outlook.kpForPossible <= 9 ? outlook.kpForPossible : null,
      placeName: placeName(),
    });
    moveChartCursor(chartEl, state.view === 'aurora' ? state.auroraMs : null);
  }

  // --- Eruptions --------------------------------------------------------------------
  const drawList = (): void =>
    renderEruptionList(listEl, eruptions, {
      units: state.units,
      selectedId: state.selectedId,
      superlatives,
      onSelect: (id) => select(id, 'list'),
    });
  const drawDetail = (): void =>
    renderEruptionDetail(
      detailEl,
      selected(),
      {
        units: state.units,
        superlatives,
        nowMs,
        timeMs: state.sunMs,
        scene: !root.classList.contains('no-webgl'),
        onClose: () => {
          const id = state.selectedId;
          select(null, 'close');
          // Put keyboard focus back where the visitor came from.
          if (id) listEl.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)?.focus();
        },
      },
      loadedCme.payload?.source[0],
    );

  // --- The key under the scene, and its description for screen readers --------------
  const legend = byId('legend');
  const key = (cls: string, text: string): HTMLElement =>
    h('span', { class: `scene__key ${cls}` }, text);
  function drawLegend(): void {
    if (state.view === 'sun') {
      legend.replaceChildren(
        key('scene__key--bright', 'expected at Earth'),
        key('', 'misses Earth or not modelled'),
        h('span', null, 'Sun and Earth drawn larger than life'),
      );
      const reaching = eruptions.filter(reachesEarth).length;
      sceneEl.setAttribute(
        'aria-label',
        '3D view of this week’s eruptions travelling from the Sun towards Earth’s orbit',
      );
      byId('scene-description').textContent =
        `The Sun is in the middle and Earth sits to one side on its orbit. ${eruptions.length - undrawn} of this week’s ${eruptions.length} eruptions are drawn as shells moving outward in the direction each was measured; NASA’s model expects ${reaching} of them to reach Earth. Arrow keys turn the view and plus and minus zoom. Every eruption is in the list.`;
      return;
    }
    const reading = readingAt(readings, state.auroraMs);
    legend.replaceChildren(
      h(
        'span',
        { id: 'legend-kp' },
        reading
          ? `Band: aurora zone at Kp ${formatKp(reading.kp)}, ${reading.kind === 'observed' ? 'measured' : 'forecast'}`
          : 'No Kp value for this time',
      ),
      h('span', null, 'Thin line: may be seen low on the horizon'),
      h('span', null, 'Day and night follow the timeline'),
    );
    sceneEl.setAttribute(
      'aria-label',
      '3D globe showing the aurora zone for the Kp index and your place',
    );
    byId('scene-description').textContent =
      `A globe with the aurora zone drawn as a bright band around each magnetic pole for the Kp index at the time on the timeline, and a marker at ${placeName()}. Arrow keys turn the globe and plus and minus zoom. The answer for tonight is in the aurora panel, and the place can be changed there.`;
  }

  // --- 2D pictures when the 3D view is not available ------------------------------------
  let fallbackQueued = false;
  function drawFallback(): void {
    if (scene || !root.classList.contains('no-webgl') || fallbackQueued) return;
    fallbackQueued = true;
    requestAnimationFrame(() => {
      fallbackQueued = false;
      void import('./flat.ts').then(({ renderSunDiagram, renderAuroraMap }) => {
        if (state.view === 'sun') {
          renderSunDiagram(fallbackEl, eruptions, state.sunMs, state.selectedId);
        } else {
          void renderAuroraMap(fallbackEl, kpAt(state.auroraMs), state.choice.place, placeName());
        }
      });
    });
  }

  // --- Selecting an eruption ----------------------------------------------------------
  function select(id: string | null, from: 'list' | 'scene' | 'tour' | 'close'): void {
    state.selectedId = id;
    const e = selected();
    // An eruption lives in the Sun view: picking one leaves the globe.
    if (e && state.view === 'aurora' && from !== 'tour') setView('sun');
    // If its shell is not in the picture at the timeline's moment, go to when it was.
    if (e && from === 'list' && canDraw(e)) {
      const au = eruptionDistanceAu(e, state.sunMs);
      const shown = eruptionTimeAtAu(e, SHOWN_AT_AU);
      if ((au === null || au < 0.12) && shown !== null) {
        timeline.pause();
        setSunTime(clamp(shown, sunStart, sunEnd));
        if (state.view === 'sun') timeline.set(state.sunMs);
      }
    }
    markSelected(listEl, id);
    drawDetail();
    scene?.setSelected(id);
    drawFallback();
    status.textContent = e ? `Selected the eruption of ${formatDateTime(e.startAt)}.` : '';
    if (!e) return;
    if (from === 'list') {
      if (canDraw(e)) scene?.focus(id);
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

  function setSunTime(ms: number): void {
    state.sunMs = ms;
    scene?.setSunTime(ms);
    const e = selected();
    const live = e && document.getElementById('detail-live');
    if (e && live) live.textContent = liveLine(e, ms, state.units);
    drawFallback();
  }
  let legendKp: number | null | undefined;
  function setAuroraTime(ms: number): void {
    state.auroraMs = ms;
    const value = kpAt(ms);
    scene?.setAuroraTime(ms, value);
    moveChartCursor(chartEl, ms);
    if (value !== legendKp) {
      legendKp = value;
      drawLegend();
      drawFallback();
    }
  }

  // --- Timeline modes ----------------------------------------------------------------------
  const sunMode = (): TimelineMode => ({
    min: sunStart,
    max: sunEnd,
    step: STEP_MS,
    value: state.sunMs,
    playDurationMs: 32_000,
    playLabel: 'Play the week’s eruptions',
    groupLabel: 'Timeline: the past 7 days and the next few',
    ticks: dayTicks(sunStart, sunEnd),
    clock: formatDateTime,
    jump: { label: 'Now', value: () => clamp(nowMs, sunStart, sunEnd) },
    onChange: setSunTime,
    onPlayChange: (playing) => playing && scene?.stopAutoRotate(),
  });
  const auroraMode = (): TimelineMode => ({
    min: auroraStart,
    max: auroraEnd,
    step: STEP_MS,
    value: state.auroraMs,
    playDurationMs: 36_000,
    playLabel: 'Play the Kp index and the forecast',
    groupLabel: 'Timeline: the past 3 days and NOAA’s forecast',
    ticks: dayTicks(auroraStart, auroraEnd),
    clock: (ms) => {
      const reading = readingAt(readings, ms);
      return reading
        ? `${formatDateTime(ms)} · Kp ${formatKp(reading.kp)}`
        : // Whether that value is measured or forecast is in the key under the globe.
          formatDateTime(ms);
    },
    jump: { label: 'Now', value: () => clamp(nowMs, auroraStart, auroraEnd) },
    onChange: setAuroraTime,
  });
  const timeline = createTimeline(state.view === 'sun' ? sunMode() : auroraMode());

  // --- Sun to Earth / Aurora tonight ---------------------------------------------------------
  const disable = (view: SpaceView, why: string): void => {
    const input = viewEl.querySelector<HTMLInputElement>(`input[value="${view}"]`)!;
    input.disabled = true;
    input.parentElement!.title = why;
  };
  if (!cme) disable('sun', 'The list of eruptions has not arrived yet');
  if (!kp) disable('aurora', 'The Kp index has not arrived yet');
  function setView(view: SpaceView): void {
    if ((view === 'sun' && !cme) || (view === 'aurora' && !kp)) return;
    if (view === state.view) return;
    state.view = view;
    root.classList.toggle('view-aurora', view === 'aurora');
    for (const input of viewEl.querySelectorAll<HTMLInputElement>('input')) {
      input.checked = input.value === view;
    }
    scene?.setView(view);
    if (view === 'aurora') {
      timeline.use(auroraMode());
      scene?.setAuroraTime(state.auroraMs, kpAt(state.auroraMs));
      moveChartCursor(chartEl, state.auroraMs);
      status.textContent = `Showing the globe and the aurora zone, with ${placeName()} marked.`;
    } else {
      timeline.use(sunMode());
      scene?.setSunTime(state.sunMs);
      moveChartCursor(chartEl, null);
      status.textContent = 'Showing the Sun, Earth and this week’s eruptions.';
    }
    legendKp = undefined;
    drawLegend();
    drawFallback();
  }
  root.classList.toggle('view-aurora', state.view === 'aurora');
  for (const input of viewEl.querySelectorAll<HTMLInputElement>('input')) {
    input.checked = input.value === state.view;
  }
  bindSegmented<SpaceView>(viewEl, state.view, setView);

  // --- The place ---------------------------------------------------------------------------------
  function setPlace(choice: PlaceChoice, from: 'form' | 'globe' | 'device'): void {
    state.choice = choice;
    savePlace(choice);
    drawAurora();
    drawKp();
    drawLegend();
    scene?.setPlace(choice.place, choice.place.name);
    drawFallback();
    tour = makeTour();
    status.textContent = outlook
      ? `Place set to ${choice.place.name}. Aurora chance tonight: ${AURORA_ANSWER[outlook.level]}.`
      : `Place set to ${choice.place.name}.`;
    if (from === 'globe' && !WIDE.matches) {
      byId('aurora').scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  }
  byId('place-options').replaceChildren(...placeOptions());
  const choosePlace = (): void => {
    const typed = placeInput.value;
    if (typed.trim() === placeLabel(state.choice.place)) return;
    const found = findPlace(typed);
    if (found) setPlace({ place: found, origin: 'chosen' }, 'form');
    else {
      placeNote.textContent =
        'That place is not in the list. Pick one from the suggestions, or tap the globe in the Aurora tonight view.';
    }
  };
  placeInput.addEventListener('change', choosePlace);
  placeInput.addEventListener('focus', () => placeInput.select());
  byId<HTMLFormElement>('place-form').addEventListener('submit', (event) => {
    event.preventDefault();
    choosePlace();
  });
  const locate = byId<HTMLButtonElement>('place-locate');
  if (!('geolocation' in navigator)) locate.hidden = true;
  // The browser asks for permission only when this button is pressed.
  locate.addEventListener('click', () => {
    locate.disabled = true;
    placeNote.textContent = 'Asking your browser where you are…';
    navigator.geolocation.getCurrentPosition(
      (position) => {
        locate.disabled = false;
        const spot: LatLon = { lat: position.coords.latitude, lon: position.coords.longitude };
        setPlace(
          { place: customPlace(spot.lat, spot.lon, nameForSpot(spot)), origin: 'device' },
          'device',
        );
      },
      () => {
        locate.disabled = false;
        placeNote.textContent =
          'Your browser did not share a location. That is fine: type a city instead, or tap the globe in the Aurora tonight view.';
      },
      { maximumAge: 3_600_000, timeout: 15_000 },
    );
  });

  bindUnits(byId('units'), state.units, (units) => {
    state.units = units;
    setUnits(units);
    drawAurora();
    drawList();
    drawDetail();
    tour = makeTour();
  });

  drawAurora();
  drawKp();
  drawList();
  drawDetail();
  drawLegend();

  const hero = document.querySelector<HTMLElement>('.hero')!;

  // --- Guided tour ------------------------------------------------------------------------
  const tourButton = byId<HTMLButtonElement>('tour-start');
  /** What the current tour stop looks at; undefined when no tour is running. */
  let tourFocus: string | null | undefined;
  const makeTour = () =>
    createTourUi({
      stops: buildSpaceTour(
        { kp, cme, placeName: placeName(), outlook },
        {
          speed,
          day: formatMonthDay,
          weekday: formatWeekday,
          distance: (km) => `about ${quantityText(formatKm(km, state.units))}`,
          window: windowFormatter(
            state.choice.place.zone !== deviceZone() ? state.choice.place.zone : null,
          ),
        },
        nowMs,
      ),
      onStop: (stop) => {
        timeline.pause();
        if (stop.view === 'sun' || stop.view === 'aurora') setView(stop.view);
        if (stop.view === 'aurora') {
          select(null, 'tour');
          if (stop.timeMs !== null) {
            const ms = clamp(stop.timeMs, auroraStart, auroraEnd);
            timeline.set(ms);
            setAuroraTime(ms);
          }
          tourFocus = undefined;
          return;
        }
        if (stop.view === 'sun') {
          if (stop.timeMs !== null) {
            const ms = clamp(stop.timeMs, sunStart, sunEnd);
            timeline.set(ms);
            setSunTime(ms);
          }
          select(stop.focusId, 'tour');
          tourFocus = stop.focusId;
          scene?.focus(stop.focusId);
          return;
        }
        // The last stop hands over: nothing selected, the view left as it is.
        select(null, 'tour');
        tourFocus = undefined;
      },
      onEnd: () => {
        tourFocus = undefined;
        root.classList.remove('is-touring');
        markTourSeen(FEATURE);
        tourButton.textContent = 'Replay the tour';
      },
    });
  let tour = makeTour();
  const startTour = (focus: boolean): void => {
    root.classList.add('is-touring');
    tour.start(focus);
  };
  tourButton.hidden = false;
  tourButton.textContent = tourSeen(FEATURE) ? 'Replay the tour' : 'Take the tour';
  tourButton.addEventListener('click', () => startTour(true));

  // First visit: open the tour, unless the visitor asked for reduced motion.
  // It starts before the 3D view has loaded: words first, picture right behind.
  if (!tourSeen(FEATURE) && !reducedMotion) startTour(false);

  // --- 3D scene, or the 2D pictures when WebGL is missing ---------------------------------------
  if (hasWebGL()) {
    try {
      // Headline, aurora answer, lists and tour card reach the screen before any 3D work.
      await afterPaint();
      const { createSpaceScene } = await import('./scene.ts');
      await afterPaint();
      scene = createSpaceScene({
        container: sceneEl,
        labels: byId('scene-labels'),
        eruptions,
        view: state.view,
        sunMs: state.sunMs,
        auroraMs: state.auroraMs,
        kp: kpAt(state.auroraMs),
        place: state.choice.place,
        placeName: placeName(),
        label: shellLabel,
        reducedMotion,
        // On wide screens the panel floats over the right edge of the scene.
        insetRight: () => (WIDE.matches ? listEl.closest('.panel')!.clientWidth + 16 : 0),
        // The picture is centred in what the headline and the controls leave free.
        // On a wide screen the headline may overlap its edge; on a phone it may not.
        insetTop: () =>
          WIDE.matches
            ? hero.offsetHeight * 0.8
            : Math.max(
                sceneEl.clientHeight * 0.4,
                hero.getBoundingClientRect().bottom - sceneEl.getBoundingClientRect().top,
              ),
        insetBottom: () =>
          WIDE.matches
            ? window.innerHeight - viewEl.getBoundingClientRect().top
            : legend.offsetHeight + 16,
        // On a wide screen the headline lies over the picture.
        keepClear: () => (WIDE.matches ? hero.getBoundingClientRect() : null),
        onPick: (id) => select(id, 'scene'),
        onPickPlace: (spot) =>
          setPlace(
            { place: customPlace(spot.lat, spot.lon, nameForSpot(spot)), origin: 'chosen' },
            'globe',
          ),
      });
      scene.setSelected(state.selectedId);
      // Catch up with a tour that moved on while the scene was loading.
      if (tourFocus !== undefined) scene.focus(tourFocus, true);
    } catch (err) {
      console.warn('3D view unavailable, showing the 2D view instead.', err);
      scene = null;
    }
  }
  if (!scene) {
    root.classList.add('no-webgl');
    sceneEl.removeAttribute('tabindex');
    drawDetail();
    drawFallback();
  }
}

void start();
