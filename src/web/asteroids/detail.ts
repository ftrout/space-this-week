// The detail card for one asteroid: a plain verdict, four stats that each
// carry a picture-able comparison, a to-scale drawing, and explainers.
import {
  airlinerTime,
  earthsInARow,
  energyComparison,
  impactEnergyMt,
  impactSpeedKms,
  lightTime,
  likelyBurnsUp,
  plainEnergy,
  REFERENCE,
  sizeComparison,
  timesAroundEarth,
  tripAtSpeed,
} from '../../shared/compare.ts';
import { LUNAR_DISTANCE_KM } from '../../shared/constants.ts';
import { GLOSSARY } from '../../shared/glossary.ts';
import { formatLd, isCertainMiss } from '../../shared/headline.ts';
import {
  SUPERLATIVE_LABEL,
  superlativesOf,
  typicalDiameterM,
  type Superlatives,
} from '../../shared/superlatives.ts';
import { distanceKm } from '../../shared/trajectory.ts';
import type { Flyby } from '../../shared/types.ts';
import {
  formatDistance,
  formatSize,
  formatSpeed,
  quantityText,
  type Quantity,
  type UnitSystem,
} from '../../shared/units.ts';
import { explainer } from '../lib/chrome.ts';
import { h } from '../lib/dom.ts';
import { formatDay, formatTime, formatUncertainty, relativeTime, zoneName } from '../lib/time.ts';
import { sizeText } from './list.ts';
import { isPlanView, scaleDrawing } from './silhouettes.ts';

export interface DetailContext {
  units: UnitSystem;
  superlatives: Superlatives;
  nowMs: number;
  timeMs: number;
  onClose: () => void;
}

const dist = (km: number, units: UnitSystem): string => quantityText(formatDistance(km, units));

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

/** A comparison for the miss distance that suits how far it is. */
function distanceComparison(f: Flyby): string {
  const light = lightTime(f.missKm).text;
  if (f.missLd < 1) {
    const earths = earthsInARow(f.missKm);
    return earths === 1
      ? `About one Earth\u2019s width, or ${light}`
      : `About ${earths} Earths side by side, or ${light}`;
  }
  if (f.missLd < 20) return `${timesAroundEarth(f.missKm).text}, or ${light}`;
  return `${airlinerTime(f.missKm).text}, or ${light}`;
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

function verdict(f: Flyby, units: UnitSystem): HTMLElement {
  const where = f.missLd < 1 ? ', inside the Moon\u2019s orbit' : '';
  const wide = f.missMaxKm / f.missMinKm > 1.05;
  const range = wide
    ? ` Its orbit is still being pinned down: JPL puts the pass between ${dist(f.missMinKm, units)} and ${dist(f.missMaxKm, units)}.`
    : '';
  if (isCertainMiss(f)) {
    return h(
      'p',
      { class: 'detail__verdict' },
      h('strong', null, 'Will not hit Earth.'),
      ` It passes ${dist(f.missKm, units)} away${where}.${range}`,
    );
  }
  return h(
    'p',
    { class: 'detail__verdict' },
    `JPL\u2019s best estimate is a miss by ${dist(f.missKm, units)}.${range} See the JPL page below for the latest.`,
  );
}

/** "What if it did hit?": assumptions stated, and the miss stated first. */
function whatIf(f: Flyby, units: UnitSystem): HTMLDetailsElement {
  const body: (HTMLElement | false)[] = [];
  body.push(
    h(
      'p',
      null,
      isCertainMiss(f)
        ? `It will not. This pass stays ${dist(f.missKm, units)} from Earth, and no closer than ${dist(f.missMinKm, units)} even at the edge of JPL\u2019s uncertainty. The rest of this box is a thought experiment.`
        : `JPL\u2019s best estimate for this pass is a miss by ${dist(f.missKm, units)}. The rest of this box is a thought experiment, not a forecast.`,
    ),
  );

  if (f.diameterMinM === null || f.diameterMaxM === null) {
    body.push(h('p', null, 'Its size is unknown, so there is no honest estimate to give.'));
  } else if (likelyBurnsUp(f.diameterMaxM)) {
    body.push(
      h(
        'p',
        null,
        `An object this small (${sizeText(f, units)}) would most likely break apart and burn up high in the atmosphere, causing little or no damage on the ground. NASA says that is the usual fate of space rocks under about 25 meters.`,
      ),
    );
  } else {
    const speed = impactSpeedKms(f.vInfKms ?? f.speedKms);
    const low = impactEnergyMt(f.diameterMinM, speed);
    const high = impactEnergyMt(f.diameterMaxM, speed);
    const typical = Math.sqrt(low * high);
    const amount =
      f.diameterMinM === f.diameterMaxM
        ? plainEnergy(low)
        : `somewhere between ${plainEnergy(low).replace('about ', '')} and ${plainEnergy(high).replace('about ', '')}`;
    body.push(
      h(
        'p',
        null,
        `If a body this size ever did reach Earth, it would arrive with the energy of ${amount}: ${energyComparison(typical)}. What that meant on the ground would depend on what it is made of, the angle it came in at, and where.`,
      ),
      h(
        'p',
        { class: 'muted' },
        `Assumptions: a solid sphere ${sizeText(f, units)} across; a density of ${REFERENCE.asteroidDensityKgM3.value.toLocaleString('en-US')} kg/m\u00b3, the value JPL\u2019s Sentry system assumes; arriving at ${quantityText(formatSpeed(speed, units))}, its approach speed plus the pull of Earth\u2019s gravity. Real asteroids differ on all three.`,
      ),
    );
  }
  body.push(
    h(
      'p',
      { class: 'muted' },
      'Sources: ',
      h('a', { href: REFERENCE.burnsUpBelowM.source, rel: 'noopener' }, 'NASA asteroid facts'),
      ', ',
      h('a', { href: REFERENCE.asteroidDensityKgM3.source, rel: 'noopener' }, 'JPL Sentry'),
      ', ',
      h('a', { href: REFERENCE.chelyabinskMt.source, rel: 'noopener' }, 'JPL fireball data'),
      '.',
    ),
  );
  return h(
    'details',
    { class: 'explain' },
    h('summary', null, 'What if it did hit?'),
    h('div', { class: 'explain__body' }, ...body),
  );
}

function scaleFigure(f: Flyby, units: UnitSystem): HTMLElement | false {
  const typical = typicalDiameterM(f);
  if (typical === null || f.diameterMinM === null || f.diameterMaxM === null) return false;
  const { landmark } = sizeComparison(typical);
  const landmarkSize = quantityText(formatSize(landmark.meters, landmark.meters, units));
  const estimated = !f.diameterMeasured;
  return h(
    'figure',
    { class: 'scale' },
    scaleDrawing({
      landmark,
      rockM: typical,
      rangeM: estimated ? [f.diameterMinM, f.diameterMaxM] : undefined,
      rockLabel: sizeText(f, units),
      landmarkLabel: landmarkSize,
      hazardous: f.hazardous,
    }),
    h(
      'figcaption',
      null,
      `Drawn to scale next to ${landmark.name}${isPlanView(landmark.id) ? ', seen from above' : ''}.` +
        (estimated ? ' Dashed circles show the smallest and largest it could be.' : ''),
    ),
  );
}

/** "On the timeline: 12 LD away and approaching". Updated as time moves. */
export function liveLine(f: Flyby, timeMs: number, units: UnitSystem): string {
  const km = distanceKm(f, timeMs);
  const delta = timeMs - Date.parse(f.approachAt);
  const motion =
    Math.abs(delta) < 30 * 60_000
      ? 'at its closest'
      : delta < 0
        ? 'and approaching'
        : 'and moving away';
  return `${formatLd(km / LUNAR_DISTANCE_KM)} LD (${dist(km, units)}) from Earth ${motion}`;
}

export function renderDetail(el: HTMLElement, f: Flyby | null, ctx: DetailContext): void {
  if (!f) {
    el.replaceChildren(
      h(
        'div',
        { class: 'detail__empty' },
        h('h2', null, 'Pick an asteroid'),
        h(
          'p',
          { class: 'muted' },
          'Choose one from the list below, or select a dot in the 3D view, to see how close it comes, how big it is and how fast it is moving.',
        ),
      ),
    );
    return;
  }

  const typical = typicalDiameterM(f);
  const size: Quantity =
    f.diameterMinM === null || f.diameterMaxM === null
      ? { value: 'Unknown', unit: '' }
      : formatSize(f.diameterMinM, f.diameterMaxM, ctx.units);
  const sizeCompare =
    typical === null
      ? 'Too faint to estimate'
      : `${capital(sizeComparison(typical).text)}${f.diameterMeasured ? '' : ' (estimated from brightness)'}`;
  const sigma = f.timeUncertaintyMin;
  const when = relativeTime(f.approachAt, ctx.nowMs);

  const close = h(
    'button',
    { type: 'button', class: 'detail__close', 'aria-label': 'Close details' },
    '\u00d7',
  );
  close.addEventListener('click', ctx.onClose);

  el.replaceChildren(
    h(
      'article',
      { class: 'detail', 'aria-labelledby': 'detail-name' },
      h(
        'header',
        { class: 'detail__head' },
        h(
          'div',
          null,
          h('p', { class: 'eyebrow' }, 'Asteroid'),
          h('h2', { class: 'detail__name', id: 'detail-name', tabindex: -1 }, f.name),
        ),
        close,
        h(
          'ul',
          { class: 'tags', 'aria-label': 'Labels' },
          ...superlativesOf(f.id, ctx.superlatives).map((k) =>
            h('li', { class: 'tag tag--select' }, SUPERLATIVE_LABEL[k]),
          ),
          f.hazardous && h('li', { class: 'tag tag--hazard' }, 'Potentially hazardous'),
          f.sentry && h('li', { class: 'tag' }, 'Sentry watch list'),
        ),
      ),
      verdict(f, ctx.units),
      h(
        'dl',
        { class: 'stats' },
        stat(
          'Miss distance',
          { value: formatLd(f.missLd), unit: 'LD' },
          dist(f.missKm, ctx.units),
          distanceComparison(f),
        ),
        stat('Size', size, null, sizeCompare),
        stat(
          'Speed',
          formatSpeed(f.speedKms, ctx.units),
          'relative to Earth',
          capital(tripAtSpeed(f.speedKms).text),
        ),
        stat(
          'Closest approach',
          { value: formatTime(f.approachAt), unit: zoneName(f.approachAt) },
          formatDay(f.approachAt),
          capital(when) + (sigma ? `, give or take ${formatUncertainty(sigma)}` : ''),
        ),
      ),
      scaleFigure(f, ctx.units),
      h(
        'p',
        { class: 'detail__live' },
        'At the time on the timeline: ',
        h('span', { class: 'mono', id: 'detail-live' }, liveLine(f, ctx.timeMs, ctx.units)),
        '.',
      ),
      h(
        'div',
        null,
        f.hazardous &&
          explainer(
            GLOSSARY.potentiallyHazardous,
            'What does \u201cpotentially hazardous\u201d mean?',
          ),
        f.sentry && explainer(GLOSSARY.sentry, 'What is the Sentry watch list?'),
        whatIf(f, ctx.units),
        explainer(
          f.diameterMeasured ? GLOSSARY.uncertainty : GLOSSARY.sizeEstimate,
          f.diameterMeasured ? 'How sure are these numbers?' : 'Why is the size a range?',
        ),
      ),
      h(
        'p',
        { class: 'detail__source' },
        h('a', { href: f.jplUrl, rel: 'noopener' }, 'Orbit and observations at JPL'),
        '. Source: NASA/JPL-Caltech.',
      ),
    ),
  );
}
