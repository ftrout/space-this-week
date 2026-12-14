import '../styles/index.css';
import '../styles/feature.css';
import '../styles/panel.css';
import '../styles/iss.css';

import { horizonKm, REFERENCE, sizeComparison } from '../../shared/compare.ts';
import { EARTH_RADIUS_KM } from '../../shared/constants.ts';
import { formatLatLon, type LatLon } from '../../shared/geo.ts';
import { GLOSSARY } from '../../shared/glossary.ts';
import {
  heightComparison,
  hiddenPassNote,
  issHeadline,
  passSummary,
  sceneDescription,
  SIGHTING_CAVEAT,
  sightings as describeSightings,
  speedComparison,
  viewWords,
  whereWords,
  type IssFormat,
  type Sightings,
} from '../../shared/iss-story.ts';
import { buildIssTour } from '../../shared/iss-tour.ts';
import { elementsAgeHours, elementsAreOld, lapsPerDay, orbitMinutes } from '../../shared/iss.ts';
import {
  createOrbit,
  findPasses,
  groundTrack,
  nextLightChange,
  subsolarPoint,
  type OrbitPoint,
  type Pass,
} from '../../shared/orbit.ts';
import { customPlace } from '../../shared/places.ts';
import type { IssData } from '../../shared/types.ts';
import {
  formatKm,
  formatSize,
  formatSpeedPerSecond,
  formatSpeedPerHour,
  quantityText,
  type Quantity,
} from '../../shared/units.ts';
import { loadFeature } from '../lib/api.ts';
import { bindUnits, explainer, linkRepo, renderCredits, renderFreshness } from '../lib/chrome.ts';
import { PICTURE_CREDITS } from '../lib/site.ts';
import { byId, h } from '../lib/dom.ts';
import {
  bindPlaceForm,
  deviceZone,
  initialPlace,
  nameForSpot,
  savePlace,
  type PlaceChoice,
} from '../lib/place.ts';
import { getUnits, markTourSeen, prefersReducedMotion, setUnits, tourSeen } from '../lib/prefs.ts';
import {
  formatDateTime,
  formatTime,
  formatWeekdayShort,
  relativeTime,
  zonedClock,
  zoneName,
} from '../lib/time.ts';
import { createTimeline } from '../lib/timeline.ts';
import { createTourUi } from '../lib/tour-ui.ts';
import { afterPaint, hasWebGL } from '../lib/webgl.ts';
import type { IssFrame, IssSceneApi, IssTarget } from './scene.ts';

const FEATURE = 'iss';
const WIDE = matchMedia('(min-width: 960px)');
const HOUR_MS = 3_600_000;
/** The timeline runs from this long ago to this far ahead. */
const BACK_MS = 3 * HOUR_MS;
const AHEAD_MS = 24 * HOUR_MS;
const STEP_MS = 60_000;
/** Playing runs this many times faster than the clock: a lap in about 6 seconds. */
const PLAY_SPEED = 900;
/** The path is drawn as a point every this often. */
const TRACK_STEP_MS = 30_000;

function showNoData(headline: string, note: string): void {
  document.documentElement.classList.add('no-data');
  byId('headline').textContent = headline;
  byId('freshness').textContent = '';
  byId('timezone-note').textContent = note;
  for (const el of document.querySelectorAll<HTMLElement>('.scene, .timeline, .panel'))
    el.hidden = true;
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

function stat(label: string, value: Quantity, also: string | null, compare: string): HTMLElement {
  return h(
    'div',
    { class: 'stat' },
    h('dt', null, label),
    h(
      'dd',
      { class: 'stat__value' },
      value.value,
      value.unit && ' ',
      value.unit && h('span', { class: 'stat__unit' }, value.unit),
    ),
    also && h('dd', { class: 'stat__also' }, also),
    h('dd', { class: 'stat__compare' }, compare),
  );
}

async function start(): Promise<void> {
  linkRepo();
  const loaded = await loadFeature<IssData>('/api/iss');
  if (!loaded.payload) {
    return showNoData(
      'The space station\u2019s orbit has not arrived yet.',
      'Our server refreshes it from CelesTrak every few hours. Please check back shortly.',
    );
  }
  const envelope = loaded.payload;
  const data = envelope.data;
  const orbit = createOrbit(data.elements);
  const loadMs = Date.now();
  if (!orbit.at(loadMs)) {
    return showNoData(
      'We cannot place the space station just now.',
      'The orbit data we hold is too old to work from. Please check back shortly.',
    );
  }

  const periodMs = orbitMinutes(data) * 60_000;
  const minMs = loadMs - BACK_MS;
  const maxMs = loadMs + AHEAD_MS;
  const reducedMotion = prefersReducedMotion();
  const root = document.documentElement;
  const sceneEl = byId('scene');
  const legend = byId('legend');
  const status = byId('status');
  const hero = document.querySelector<HTMLElement>('.hero')!;
  const timelineEl = document.querySelector<HTMLElement>('.timeline')!;
  const passList = byId('pass-list');

  const state = {
    units: getUnits(),
    choice: initialPlace(),
    timeMs: loadMs,
    /** Keeping time with the clock, as opposed to a moment picked on the timeline. */
    live: true,
    selectedPass: -1,
  };
  let scene: IssSceneApi | null = null;
  /** Decided once: the wording must not promise a globe that will not come. */
  const has3d = hasWebGL();
  let passes: Pass[] = [];
  let seen: Sightings;

  // --- Words that depend on the visitor -----------------------------------------------------
  const placeName = (): string => state.choice.place.name;
  const placeZone = (): string | null => {
    const zone = state.choice.place.zone;
    return zone !== null && zone !== deviceZone() ? zone : null;
  };
  function format(): IssFormat {
    const zone = placeZone();
    const there = zonedClock(zone);
    return {
      km: (km) => quantityText(formatKm(km, state.units)),
      speed: (kms) => quantityText(formatSpeedPerHour(kms, state.units)),
      clock: (ms) => formatTime(ms),
      // Times you would go outside for are on the clocks of the place itself.
      when: (ms) =>
        `${there.dayWord(ms, Date.now())} at ${there.time(ms)}${zone ? `, ${placeName()} time` : ''}`,
    };
  }
  const pointAt = (ms: number): OrbitPoint => orbit.at(ms) ?? orbit.at(loadMs)!;

  /** Everything the globe and the flat map draw for one moment. */
  function frameAt(ms: number): IssFrame {
    const station = pointAt(ms);
    return {
      ms,
      station,
      past: groundTrack(orbit, ms - periodMs, ms, TRACK_STEP_MS),
      next: groundTrack(orbit, ms, ms + periodMs, TRACK_STEP_MS),
      sun: subsolarPoint(ms),
      horizonDeg: (horizonKm(station.altKm) / EARTH_RADIUS_KM) * (180 / Math.PI),
    };
  }

  // --- Headline and freshness ---------------------------------------------------------------
  const headline = byId('headline');
  const drawHeadline = (): void => {
    const text = issHeadline(pointAt(Date.now()), format());
    if (headline.textContent !== text) headline.textContent = text;
  };
  byId('timezone-note').textContent = `Times are shown in your time zone (${zoneName()}).`;
  renderFreshness(
    byId('freshness'),
    { ...envelope, fromDevice: loaded.from === 'device', provider: 'CelesTrak' },
    loadMs,
  );
  renderCredits(byId('credits'), envelope.source, [
    PICTURE_CREDITS.earth,
    PICTURE_CREDITS.milkyWay,
  ]);
  {
    const age = byId('orbit-age');
    const old = elementsAreOld(data, loadMs);
    age.classList.toggle('freshness--stale', old);
    age.dataset['state'] = old ? 'old' : 'recent';
    const measured = h(
      'time',
      { datetime: data.epoch },
      `${formatDateTime(data.epoch)} ${zoneName()}`,
    );
    age.replaceChildren(
      old
        ? `This orbit was measured ${Math.round(elementsAgeHours(data, loadMs) / 24)} days ago, so positions and times here may be off by more than usual. Orbit measured `
        : 'Orbit measured ',
      measured,
      old ? '.' : ` (${relativeTime(data.epoch, loadMs)}).`,
    );
  }
  byId('orbit-explain').replaceChildren(explainer(GLOSSARY.issOrbitData));
  byId('sightings-explain').replaceChildren(
    explainer(GLOSSARY.visiblePass),
    explainer(GLOSSARY.degreesUp),
  );
  byId('glossary').replaceChildren(explainer(GLOSSARY.issViewReal));

  // --- Where it is at the time on the timeline ---------------------------------------------------
  /** The next change between sunlight and shadow, worked out again only when it has passed. */
  let lightChange: { from: number; at: number | null } | null = null;
  function lightLine(point: OrbitPoint): string {
    if (!lightChange || point.ms < lightChange.from || (lightChange.at ?? Infinity) <= point.ms) {
      lightChange = { from: point.ms, at: nextLightChange(orbit, point.ms) };
    }
    if (lightChange.at === null) return 'for the whole lap, for now';
    return `until ${formatTime(lightChange.at)}`;
  }
  function drawStation(): void {
    const point = pointAt(state.timeMs);
    const fmt = format();
    byId('station-eyebrow').textContent = state.live
      ? 'Right now'
      : `${formatWeekdayShort(state.timeMs)} ${formatTime(state.timeMs)} \u00b7 ${relativeTime(state.timeMs, Date.now())}`;
    byId('station-title').textContent = capital(whereWords(point, fmt));
    byId('station-stats').replaceChildren(
      stat(
        'Height',
        formatKm(point.altKm, state.units),
        formatLatLon(point),
        capital(heightComparison(point.altKm)),
      ),
      stat(
        'Speed',
        formatSpeedPerHour(point.speedKms, state.units),
        quantityText(formatSpeedPerSecond(point.speedKms, state.units)),
        speedComparison(point.speedKms),
      ),
      stat(
        'One lap',
        { value: orbitMinutes(data).toFixed(1), unit: 'min' },
        null,
        `${lapsPerDay(data).toFixed(1)} laps of the Earth a day`,
      ),
      stat(
        'Light',
        { value: point.sunlit ? 'Sunlight' : 'Shadow', unit: '' },
        lightLine(point),
        point.sunlit ? 'The Sun is up for the crew' : 'It is night for the crew',
      ),
    );
    byId('station-view').textContent = `The crew can see ${viewWords(point.altKm, fmt)}.`;
    byId('scene-description').textContent = sceneDescription(point, placeName(), fmt);
  }
  function drawSize(): void {
    const length = REFERENCE.issLengthM.value;
    byId('station-size').replaceChildren(
      `The station is ${quantityText(formatSize(length, length, state.units))} from end to end, ${sizeComparison(length).text} (`,
      h('a', { href: REFERENCE.issLengthM.source, rel: 'noopener' }, 'NASA'),
      ').',
    );
  }

  // --- When it can be seen -----------------------------------------------------------------------
  function workOutPasses(): void {
    const { place } = state.choice;
    passes = findPasses(orbit, place, loadMs);
    seen = describeSightings(
      {
        passes,
        placeName: place.name,
        latitudeDeg: place.lat,
        inclinationDeg: data.elements.INCLINATION,
        altKm: pointAt(loadMs).altKm,
      },
      format(),
    );
    state.selectedPass = -1;
  }
  function drawSightings(): void {
    const fmt = format();
    byId('sightings-eyebrow').textContent = `When you could see it \u00b7 ${placeName()}`;
    const title = byId('sightings-title');
    title.textContent = seen.title;
    title.dataset['level'] = seen.level;
    byId('sightings-reason').textContent = seen.reason;
    passList.hidden = seen.visible.length === 0;
    passList.replaceChildren(
      ...seen.visible.map((pass, i) => {
        const w = pass.visible!;
        const minutes = Math.max(1, Math.round((w.endMs - w.startMs) / 60_000));
        const parts = [
          h('span', { class: 'entry__name' }, capital(fmt.when(w.startMs))),
          h('span', { class: 'entry__figure' }, `${minutes} min`),
          h('span', { class: 'entry__meta' }, passSummary(w)),
        ];
        // A pass on the timeline can be shown on the globe; a later one is listed only.
        if (w.peakMs > maxMs)
          return h('li', null, h('div', { class: 'entry entry--static' }, ...parts));
        const button = h(
          'button',
          {
            type: 'button',
            class: 'entry',
            'data-pass': String(i),
            'aria-pressed': String(i === state.selectedPass),
          },
          ...parts,
        );
        button.addEventListener('click', () => showPass(i));
        return h('li', null, button);
      }),
    );
    const note = byId('pass-note');
    const hidden = hiddenPassNote(seen);
    const later = seen.visible.some((p) => p.visible!.peakMs > maxMs);
    note.textContent = [
      seen.visible.length > 0 &&
        (later
          ? `Press a pass in the next 24 hours to see it on the ${has3d ? 'globe' : 'map'}.`
          : `Press a pass to see it on the ${has3d ? 'globe' : 'map'}.`),
      hidden,
    ]
      .filter(Boolean)
      .join(' ');
    note.hidden = note.textContent === '';
    byId('sightings-caveat').replaceChildren(
      `${SIGHTING_CAVEAT} For official times, use `,
      h(
        'a',
        { href: 'https://www.nasa.gov/spot-the-station', rel: 'noopener' },
        'NASA\u2019s Spot the Station',
      ),
      '.',
    );
    placeForm.show(state.choice);
  }
  const markPass = (): void => {
    for (const button of passList.querySelectorAll<HTMLButtonElement>('button.entry')) {
      button.setAttribute(
        'aria-pressed',
        String(button.dataset['pass'] === String(state.selectedPass)),
      );
    }
  };

  // --- Legend, and the flat map when there is no 3D ----------------------------------------------
  function drawLegend(): void {
    const key = (cls: string, text: string): HTMLElement =>
      h('span', { class: `scene__key ${cls}` }, text);
    legend.replaceChildren(
      key('scene__key--station', 'in sunlight'),
      key('scene__key--shadow', 'in shadow'),
      key('scene__key--ring', 'crew\u2019s view'),
      key('scene__key--place', placeName()),
      h('span', null, 'Height to scale'),
    );
  }
  // One drawing at a time. A request made while one is under way is kept and
  // drawn after it, so the map always ends on the latest time and place (the
  // first one waits for the land outlines to download).
  let mapBusy = false;
  let mapAgain = false;
  const drawFallback = async (): Promise<void> => {
    if (!root.classList.contains('no-webgl')) return;
    if (mapBusy) {
      mapAgain = true;
      return;
    }
    mapBusy = true;
    try {
      const { renderIssMap } = await import('./flat.ts');
      do {
        mapAgain = false;
        const frame = frameAt(state.timeMs);
        await renderIssMap(
          byId('scene-fallback'),
          frame,
          state.choice.place,
          placeName(),
          whereWords(frame.station, format()),
        );
      } while (mapAgain);
    } finally {
      mapBusy = false;
    }
  };

  // --- Time ----------------------------------------------------------------------------------------
  function applyTime(): void {
    drawStation();
    scene?.setFrame(frameAt(state.timeMs));
    void drawFallback();
  }
  function setLive(on: boolean): void {
    if (state.live === on) return;
    state.live = on;
    root.classList.toggle('is-live', on);
    scene?.setFollow(on);
  }
  function goLive(look: boolean): void {
    setLive(true);
    state.timeMs = Date.now();
    if (state.selectedPass >= 0) {
      state.selectedPass = -1;
      markPass();
    }
    timeline.set(state.timeMs);
    applyTime();
    if (look) scene?.lookAt('station', 'wide');
  }
  root.classList.add('is-live');

  const timeline = createTimeline({
    min: minMs,
    max: maxMs,
    step: STEP_MS,
    value: state.timeMs,
    playDurationMs: (maxMs - minMs) / PLAY_SPEED,
    playLabel: 'Play the next day, speeded up',
    groupLabel: 'Timeline: from 3 hours ago to 24 hours ahead',
    ticks: ['\u22123 h', 'next 12 h', '12 to 24 h'],
    clock: (value) =>
      state.live
        ? `Live \u00b7 ${formatTime(value)}`
        : `${formatWeekdayShort(value)} ${formatTime(value)}`,
    jump: { label: 'Now', value: () => Date.now() },
    onChange: (value) => {
      setLive(false);
      state.timeMs = value;
      if (state.selectedPass >= 0) {
        state.selectedPass = -1;
        markPass();
      }
      applyTime();
    },
    onPlayChange: (playing) => {
      root.classList.toggle('is-playing', playing);
      // When it stops, bring the station back into view.
      if (!playing && !state.live) scene?.lookAt('station', 'wide');
    },
  });
  // Registered after the timeline's own handler, so this runs second: "Now"
  // means keep time with the clock again, not just jump to this minute.
  byId('now').addEventListener('click', () => {
    goLive(true);
    status.textContent = 'Back to the present: the view keeps time with the clock.';
  });
  // Letting go of the slider (or an arrow key) brings the station into view.
  byId('scrub').addEventListener('change', () => {
    if (!state.live) scene?.lookAt('station', 'wide');
  });
  byId('find-station').addEventListener('click', () => {
    scene?.lookAt('station', 'wide');
    if (state.live) scene?.setFollow(true);
    status.textContent = `The space station is ${whereWords(pointAt(state.timeMs), format())}.`;
    if (!WIDE.matches && scene) {
      sceneEl.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  });

  // Once a second: the headline, and everything else while the page keeps time.
  const tick = (): void => {
    if (document.hidden) return;
    drawHeadline();
    if (state.live) {
      state.timeMs = Math.min(maxMs, Date.now());
      timeline.set(state.timeMs);
      applyTime();
    }
  };
  setInterval(tick, 1000);
  document.addEventListener('visibilitychange', tick);

  function showPass(i: number): void {
    const w = seen.visible[i]?.visible;
    if (!w) return;
    timeline.pause();
    setLive(false);
    state.timeMs = w.peakMs;
    state.selectedPass = i;
    markPass();
    timeline.set(state.timeMs);
    applyTime();
    scene?.lookAt('place', 'close');
    status.textContent = `Showing the station at its highest over ${placeName()}, ${format().when(w.peakMs)}. Press Now to come back to the present.`;
    if (!WIDE.matches && scene) {
      sceneEl.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  }

  // --- The place ---------------------------------------------------------------------------------
  function setPlace(choice: PlaceChoice, from: 'form' | 'globe' | 'device'): void {
    state.choice = choice;
    savePlace(choice);
    workOutPasses();
    drawSightings();
    drawLegend();
    drawStation();
    scene?.setPlace(choice.place, choice.place.name);
    void drawFallback();
    tour = makeTour();
    status.textContent = `Place set to ${choice.place.name}. ${seen.level === 'soon' ? `Next time you could see the station: ${seen.title}.` : `${seen.title}.`}`;
    if (from === 'globe' && !WIDE.matches) {
      byId('sightings').scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  }
  const placeForm = bindPlaceForm({
    current: () => state.choice,
    onChoose: (choice, from) => setPlace(choice, from),
    tapHint: has3d ? 'tap the globe' : 'press \u201cUse my location\u201d',
  });

  bindUnits(byId('units'), state.units, (units) => {
    state.units = units;
    setUnits(units);
    workOutPasses();
    drawHeadline();
    drawStation();
    drawSize();
    drawSightings();
    tour = makeTour();
  });

  workOutPasses();
  drawHeadline();
  drawStation();
  drawSize();
  drawSightings();
  drawLegend();

  // --- Guided tour ------------------------------------------------------------------------
  const tourButton = byId<HTMLButtonElement>('tour-start');
  /** Where the current tour stop looks; undefined when no tour is running. */
  let tourLook: { target: IssTarget; zoom: 'wide' | 'close' } | undefined;
  const CLOSE_STOPS = new Set(['overview', 'view', 'sighting']);
  const makeTour = () =>
    createTourUi({
      stops: buildIssTour(
        { data, orbit, placeName: placeName(), sightings: seen },
        format(),
        Date.now(),
      ),
      onStop: (stop) => {
        timeline.pause();
        // Two stops look at another moment (the edge of night, the next pass);
        // the rest keep time with the clock.
        const timed =
          (stop.id === 'light' || stop.id === 'sighting') &&
          stop.timeMs !== null &&
          stop.timeMs > Date.now() &&
          stop.timeMs <= maxMs;
        if (timed) {
          setLive(false);
          state.timeMs = stop.timeMs!;
          timeline.set(state.timeMs);
          applyTime();
        } else goLive(false);
        tourLook = {
          target: stop.focusId === 'place' ? 'place' : 'station',
          zoom: CLOSE_STOPS.has(stop.id) ? 'close' : 'wide',
        };
        scene?.lookAt(tourLook.target, tourLook.zoom);
      },
      onEnd: () => {
        tourLook = undefined;
        root.classList.remove('is-touring');
        markTourSeen(FEATURE);
        tourButton.textContent = 'Replay the tour';
        scene?.refit();
      },
    });
  let tour = makeTour();
  const startTour = (focus: boolean): void => {
    root.classList.add('is-touring');
    tour.start(focus);
    scene?.refit();
  };
  tourButton.hidden = false;
  tourButton.textContent = tourSeen(FEATURE) ? 'Replay the tour' : 'Take the tour';
  tourButton.addEventListener('click', () => startTour(true));

  // First visit: open the tour, unless the visitor asked for reduced motion.
  // It starts before the 3D view has loaded: words first, picture right behind.
  if (!tourSeen(FEATURE) && !reducedMotion) startTour(false);

  // --- 3D globe, or the flat map when WebGL is missing ---------------------------------------
  const tourCard = byId('tour');
  if (has3d) {
    try {
      // Headline, panel and tour card reach the screen before any 3D work.
      await afterPaint();
      const { createIssScene } = await import('./scene.ts');
      await afterPaint();
      scene = createIssScene({
        container: sceneEl,
        labels: byId('scene-labels'),
        frame: frameAt(state.timeMs),
        place: state.choice.place,
        placeName: placeName(),
        reducedMotion,
        follow: state.live,
        // On wide screens the panel floats over the right edge of the scene.
        insetRight: () => (WIDE.matches ? passList.closest('.panel')!.clientWidth + 16 : 0),
        // On a phone the headline (or the tour card) lies over the top of the
        // scene and the legend over the bottom; the globe sits between them.
        insetTop: () => {
          if (WIDE.matches) return hero.offsetHeight * 0.7;
          const cover = tourCard.hidden ? hero : tourCard;
          return Math.max(
            sceneEl.clientHeight * 0.3,
            cover.getBoundingClientRect().bottom - sceneEl.getBoundingClientRect().top,
          );
        },
        insetBottom: () =>
          WIDE.matches
            ? window.innerHeight -
              Math.min(legend.getBoundingClientRect().top, timelineEl.getBoundingClientRect().top)
            : legend.offsetHeight + 16,
        onPickPlace: (spot: LatLon) =>
          setPlace(
            { place: customPlace(spot.lat, spot.lon, nameForSpot(spot)), origin: 'chosen' },
            'globe',
          ),
      });
      // Catch up with a tour that moved on while the scene was loading.
      if (tourLook) scene.lookAt(tourLook.target, tourLook.zoom, true);
    } catch (err) {
      console.warn('3D globe unavailable, showing the flat map instead.', err);
      scene = null;
    }
  }
  if (!scene) {
    root.classList.add('no-webgl');
    sceneEl.removeAttribute('tabindex');
    byId('find-station').hidden = true;
    void drawFallback();
  }
}

void start();
