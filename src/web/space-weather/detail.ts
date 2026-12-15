// The detail card for one eruption: a plain sentence first, then four stats
// that each carry a comparison people can picture, then the explainers.
import { directionWords, eruptionDistanceAu, canDraw } from '../../shared/cme-motion.ts';
import {
  cmeSpeedClass,
  cmeWidthAtEarth,
  REFERENCE,
  sunToEarthTime,
  tripAtSpeed,
} from '../../shared/compare.ts';
import { AU_KM } from '../../shared/constants.ts';
import { GLOSSARY } from '../../shared/glossary.ts';
import {
  EARTH_IMPACT_LABEL,
  reachesEarth,
  spaceSuperlativesOf,
  type SpaceSuperlative,
} from '../../shared/space-weather.ts';
import type { Eruption, Source } from '../../shared/types.ts';
import {
  formatDistance,
  formatSpeed,
  quantityText,
  type Quantity,
  type UnitSystem,
} from '../../shared/units.ts';
import { explainer } from '../lib/chrome.ts';
import { h } from '../lib/dom.ts';
import {
  formatDate,
  formatDateTime,
  formatMonthDay,
  formatTime,
  formatWeekday,
  relativeTime,
  zoneName,
} from '../lib/time.ts';

export interface DetailContext {
  units: UnitSystem;
  superlatives: Record<SpaceSuperlative, Eruption | null>;
  nowMs: number;
  timeMs: number;
  /** False when the 3D view could not be shown. */
  scene: boolean;
  onClose: () => void;
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const ARRIVAL_ERROR = `give or take about ${REFERENCE.cmeArrivalErrorHours.value} hours`;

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

/** A sentence that says what this means for Earth, before any number. */
function verdict(e: Eruption, nowMs: number): string {
  const when = e.earthArrivalAt
    ? `${formatWeekday(e.earthArrivalAt)} at about ${formatTime(e.earthArrivalAt)}`
    : '';
  const past = e.earthArrivalAt !== null && Date.parse(e.earthArrivalAt) < nowMs;
  const expects = past ? 'NASA\u2019s model had' : 'NASA\u2019s model has';
  const tail = past ? '' : `, ${ARRIVAL_ERROR}`;
  switch (e.earth) {
    case 'direct':
      return `${expects} this cloud reaching Earth on ${when}${tail}. An arrival can disturb Earth\u2019s magnetic field, which is when aurora spreads.`;
    case 'glancing':
      return `${expects} the edge of this cloud brushing past Earth on ${when}${tail}: a glancing blow, not a direct hit.`;
    case 'minor':
      return `${expects} this cloud giving Earth a minor brush on ${when}${tail}.`;
    case 'none':
      return 'NASA\u2019s model has this cloud missing Earth.';
    case 'not-modelled':
      return 'NASA has not run its arrival model for this one, so there is no forecast of where it goes.';
  }
}

function stats(e: Eruption, ctx: DetailContext): HTMLElement[] {
  const out: HTMLElement[] = [];
  if (e.speedKms !== null) {
    const cls = cmeSpeedClass(e.speedKms);
    out.push(
      stat(
        'Speed',
        formatSpeed(e.speedKms, ctx.units),
        `${cls.letter} class: ${cls.word}`,
        `${tripAtSpeed(e.speedKms).text}. At that pace, Sun to Earth takes ${sunToEarthTime(e.speedKms).text}.`,
      ),
    );
  }
  if (e.halfAngleDeg !== null) {
    out.push(
      stat(
        'Width',
        { value: `${Math.round(e.halfAngleDeg * 2)}\u00b0`, unit: 'cone' },
        `${Math.round(e.halfAngleDeg)}\u00b0 either side of its center`,
        `At Earth\u2019s distance that is ${cmeWidthAtEarth(e.halfAngleDeg).text}.`,
      ),
    );
  }
  out.push(
    stat(
      'Left the Sun',
      { value: formatDate(e.startAt), unit: '' },
      `${formatTime(e.startAt)} ${zoneName(e.startAt)}`,
      capital(relativeTime(e.startAt, ctx.nowMs)),
    ),
  );
  out.push(
    e.earthArrivalAt && reachesEarth(e)
      ? stat(
          'At Earth',
          { value: formatMonthDay(e.earthArrivalAt), unit: '' },
          `about ${formatTime(e.earthArrivalAt)} ${zoneName(e.earthArrivalAt)}`,
          `${capital(ARRIVAL_ERROR)}. ${EARTH_IMPACT_LABEL[e.earth]}.`,
        )
      : stat(
          'At Earth',
          { value: e.earth === 'none' ? 'No arrival' : 'No forecast', unit: '' },
          null,
          `${EARTH_IMPACT_LABEL[e.earth]}.`,
        ),
  );
  return out;
}

/** Where the cloud's leading edge is at the timeline's moment. */
export function liveLine(e: Eruption, timeMs: number, units: UnitSystem): string {
  if (timeMs < Date.parse(e.startAt)) return 'it has not left the Sun yet';
  const au = canDraw(e) ? eruptionDistanceAu(e, timeMs) : null;
  if (au === null)
    return 'its leading edge is beyond the orbit of Mars, or was never tracked this far';
  return `its leading edge is about ${quantityText(formatDistance(au * AU_KM, units))} from the Sun, ${Math.round(au * 100)}% of Earth\u2019s distance`;
}

const closeButton = (onClose: () => void): HTMLButtonElement => {
  const close = h(
    'button',
    { type: 'button', class: 'detail__close', 'aria-label': 'Close details' },
    '\u00d7',
  );
  close.addEventListener('click', onClose);
  return close;
};

export function renderEruptionDetail(
  el: HTMLElement,
  e: Eruption | null,
  ctx: DetailContext,
  donki: Source | undefined,
): void {
  if (!e) {
    el.replaceChildren();
    return;
  }
  const elsewhere = e.reaches.map(
    (r) => `${r.place} on ${formatMonthDay(r.arrivalAt)}${r.glancing ? ' (glancing blow)' : ''}`,
  );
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
          h('p', { class: 'eyebrow' }, 'Eruption on the Sun'),
          h(
            'h2',
            { class: 'detail__name', id: 'detail-name', tabindex: -1 },
            formatDateTime(e.startAt),
          ),
        ),
        closeButton(ctx.onClose),
        h(
          'ul',
          { class: 'tags', 'aria-label': 'Labels' },
          ...spaceSuperlativesOf(e, ctx.superlatives).map((label) =>
            h('li', { class: 'tag tag--select' }, label),
          ),
          h('li', { class: 'tag' }, EARTH_IMPACT_LABEL[e.earth]),
        ),
      ),
      h('p', { class: 'detail__verdict' }, verdict(e, ctx.nowMs)),
      h('dl', { class: 'stats' }, ...stats(e, ctx)),
      e.latDeg !== null &&
        e.lonDeg !== null &&
        h(
          'p',
          { class: 'detail__live' },
          'Aimed ',
          h('span', { class: 'mono' }, directionWords(e.latDeg, e.lonDeg)),
          e.sourceLocation || e.activeRegion
            ? `, from ${[e.activeRegion && `sunspot region ${e.activeRegion}`, e.sourceLocation && `at ${e.sourceLocation} on the Sun\u2019s face`].filter(Boolean).join(' ')}.`
            : '.',
        ),
      !canDraw(e) &&
        h(
          'p',
          { class: 'detail__live' },
          ctx.scene
            ? 'Its direction was not measured, so it is not drawn in the 3D view.'
            : 'Its direction was not measured.',
        ),
      canDraw(e) &&
        h(
          'p',
          { class: 'detail__live' },
          'At the time on the timeline, ',
          h('span', { class: 'mono', id: 'detail-live' }, liveLine(e, ctx.timeMs, ctx.units)),
          '.',
        ),
      elsewhere.length > 0 &&
        h(
          'p',
          { class: 'detail__live' },
          'The model also has it reaching: ',
          h('span', { class: 'mono' }, elsewhere.join(', ')),
          '.',
        ),
      h(
        'div',
        null,
        explainer(GLOSSARY.cme, 'What is an eruption like this?'),
        e.earth !== 'not-modelled' && explainer(GLOSSARY.arrivalForecast),
        e.speedKms !== null && explainer(GLOSSARY.speedClass, 'What do the speed classes mean?'),
        e.note &&
          h(
            'details',
            { class: 'explain' },
            h('summary', null, 'NASA forecaster\u2019s note (technical)'),
            h('div', { class: 'explain__body' }, h('p', null, e.note)),
          ),
      ),
      h(
        'p',
        { class: 'detail__source' },
        h('a', { href: e.link, rel: 'noopener' }, 'This eruption\u2019s record at NASA'),
        '. ',
        donki && h('a', { href: donki.url, rel: 'noopener' }, donki.name),
        donki && ` (${donki.credit}).`,
      ),
    ),
  );
}
