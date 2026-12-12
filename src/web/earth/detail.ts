// The detail card: one event, or the photo. A plain sentence first, then up
// to four stats that each carry a comparison people can picture, then the
// explainers for whatever jargon appeared.
import {
  areaComparison,
  journeyComparison,
  lightTime,
  plainDuration,
  stormClass,
  timesMoonDistance,
} from '../../shared/compare.ts';
import {
  agoWords,
  daysBetween,
  EARTH_SUPERLATIVE_LABEL,
  earthSuperlativesOf,
  eventAt,
  eventTitle,
  isHurricaneStrength,
  kindLabel,
  type EarthSuperlatives,
} from '../../shared/earth.ts';
import { formatLatLon } from '../../shared/geo.ts';
import { GLOSSARY } from '../../shared/glossary.ts';
import type { EarthEvent, EarthPhoto, Source } from '../../shared/types.ts';
import {
  formatArea,
  formatDistance,
  formatKm,
  formatWind,
  quantityText,
  type Quantity,
  type UnitSystem,
} from '../../shared/units.ts';
import { explainer, type Freshness } from '../lib/chrome.ts';
import { h } from '../lib/dom.ts';
import {
  formatDate,
  formatDateTime,
  formatDay,
  formatMonthYear,
  formatTime,
  relativeTime,
  zoneName,
} from '../lib/time.ts';

export interface DetailContext {
  units: UnitSystem;
  superlatives: EarthSuperlatives;
  nowMs: number;
  timeMs: number;
  /** False when the globe could not be shown, so there are no markers to select. */
  globe: boolean;
  /** True when every fire in the list came from the US reporting system. */
  firesUsOnly: boolean;
  onClose: () => void;
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const KM_PER_KNOT = 1.852;
/** South of this, an iceberg came from Antarctica. */
const ANTARCTIC_LATITUDE = -40;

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

const position = (e: { lat: number; lon: number }, note: string): HTMLElement =>
  stat('Position', { value: formatLatLon(e), unit: '' }, null, note);

const reported = (label: string, iso: string, nowMs: number): HTMLElement =>
  stat(
    label,
    { value: formatDate(iso), unit: '' },
    `${formatTime(iso)} ${zoneName(iso)}`,
    capital(relativeTime(iso, nowMs)),
  );

const hemisphere = (lat: number): string =>
  Math.abs(lat) < 23.44
    ? 'In the tropics'
    : `In the ${lat > 0 ? 'northern' : 'southern'} hemisphere`;

/** A sentence that says what this is, before any number. */
function summary(e: EarthEvent, ctx: DetailContext): string {
  switch (e.category) {
    case 'storm': {
      if (e.windKmh === null) return 'A severe storm being tracked by forecasters.';
      const scale = stormClass(e.windKmh);
      const wind = quantityText(formatWind(e.windKmh, ctx.units));
      return scale.category > 0
        ? `A storm with sustained winds of ${wind} in its latest report. That wind speed would make it a Category ${scale.category} hurricane.`
        : `A storm with sustained winds of ${wind} in its latest report: ${scale.label.toLowerCase()}.`;
    }
    case 'volcano':
      return `Activity at ${e.name}${e.place ? `, in ${e.place},` : ''} was reported on ${formatDate(e.startedAt)}. Being listed says activity was seen, not how large it is.`;
    case 'iceberg':
      return `A slab of ice${e.lat < ANTARCTIC_LATITUDE ? ' that broke from Antarctica' : ''}${e.areaKm2 !== null ? ` and now covers ${quantityText(formatArea(e.areaKm2, ctx.units))}` : ''}. It has been followed by satellite since ${formatMonthYear(e.startedAt)}.`;
    case 'wildfire':
      return e.planned
        ? `A planned burn: crews lit this fire on purpose, in weather they chose, to clear dry brush. It was reported on ${formatDate(e.startedAt)}.`
        : `A wildfire reported on ${formatDate(e.startedAt)}.` +
            (e.areaKm2 !== null
              ? ` Its size then was ${quantityText(formatArea(e.areaKm2, ctx.units))}; the list does not say whether it has grown or is out.`
              : '');
  }
}

function stats(e: EarthEvent, ctx: DetailContext): HTMLElement[] {
  const { units, nowMs } = ctx;
  switch (e.category) {
    case 'storm': {
      const out: HTMLElement[] = [];
      if (e.windKmh !== null) {
        out.push(
          stat(
            'Wind now',
            formatWind(e.windKmh, units),
            `${Math.round(e.windKmh / KM_PER_KNOT)} knots, sustained`,
            capital(stormClass(e.windKmh).text),
          ),
        );
      }
      if (e.peakWindKmh !== null) {
        out.push(
          stat(
            'Peak wind so far',
            formatWind(e.peakWindKmh, units),
            `${Math.round(e.peakWindKmh / KM_PER_KNOT)} knots`,
            stormClass(e.peakWindKmh).label,
          ),
        );
      }
      if (e.travelledKm !== null) {
        const days = daysBetween(e.startedAt, Date.parse(e.updatedAt));
        out.push(
          stat(
            'Travelled',
            formatKm(e.travelledKm, units),
            `in ${days} ${days === 1 ? 'day' : 'days'}`,
            capital(journeyComparison(e.travelledKm).text),
          ),
        );
      }
      out.push(reported('Latest report', e.updatedAt, nowMs));
      return out;
    }
    case 'volcano':
      return [reported('Reported', e.startedAt, nowMs), position(e, e.place ?? hemisphere(e.lat))];
    case 'iceberg': {
      const out: HTMLElement[] = [];
      if (e.areaKm2 !== null) {
        out.push(
          stat('Area', formatArea(e.areaKm2, units), null, capital(areaComparison(e.areaKm2).text)),
        );
      }
      if (e.travelledKm !== null) {
        out.push(
          stat(
            'Drifted',
            formatKm(e.travelledKm, units),
            `since ${formatMonthYear(e.startedAt)}`,
            capital(journeyComparison(e.travelledKm).text),
          ),
        );
      }
      out.push(
        stat(
          'Tracked for',
          {
            value: plainDuration((Date.parse(e.updatedAt) - Date.parse(e.startedAt)) / 1000),
            unit: '',
          },
          `since ${formatDate(e.startedAt)}`,
          `Latest position reported ${relativeTime(e.updatedAt, nowMs)}`,
        ),
        position(
          e,
          e.lat < ANTARCTIC_LATITUDE
            ? 'In the Southern Ocean, around Antarctica'
            : hemisphere(e.lat),
        ),
      );
      return out;
    }
    case 'wildfire': {
      const out: HTMLElement[] = [];
      if (e.areaKm2 !== null) {
        out.push(
          stat(
            'Area',
            formatArea(e.areaKm2, units),
            'when reported',
            capital(areaComparison(e.areaKm2).text),
          ),
        );
      }
      out.push(reported('Reported', e.startedAt, nowMs));
      return out;
    }
  }
}

/** "At the time on the timeline: winds of 185 km/h at 22.1°S, 170.2°E". */
export function liveLine(e: EarthEvent, timeMs: number, units: UnitSystem): string {
  const at = eventAt(e, timeMs);
  if (!at) return 'not yet reported';
  if (e.category === 'storm' && at.value !== null) {
    return `winds of ${quantityText(formatWind(at.value, units))} at ${formatLatLon(at)}`;
  }
  return `at ${formatLatLon(at)}`;
}

function explainers(e: EarthEvent, ctx: DetailContext): HTMLElement[] {
  switch (e.category) {
    case 'storm':
      return [explainer(GLOSSARY.stormScale, 'What do the hurricane categories mean?')];
    case 'volcano':
      return [explainer(GLOSSARY.listedVolcano)];
    case 'iceberg':
      return [explainer(GLOSSARY.icebergNames)];
    case 'wildfire':
      return [
        ...(e.planned ? [explainer(GLOSSARY.plannedBurn, 'What is a planned burn?')] : []),
        ...(ctx.firesUsOnly ? [explainer(GLOSSARY.fireCoverage)] : []),
      ];
  }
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

export function renderEventDetail(
  el: HTMLElement,
  e: EarthEvent | null,
  ctx: DetailContext,
  eonet: Source | undefined,
): void {
  if (!e) {
    el.replaceChildren(
      h(
        'div',
        { class: 'detail__empty' },
        h('h2', null, 'Pick an event'),
        h(
          'p',
          { class: 'muted' },
          ctx.globe
            ? 'Choose one from the list below, or select a marker on the globe, to see what it is, how big it is and who reported it.'
            : 'Choose one from the list below to see what it is, how big it is and who reported it.',
        ),
      ),
    );
    return;
  }
  const moves = e.track.length > 1;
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
          h('p', { class: 'eyebrow' }, kindLabel(e)),
          h('h2', { class: 'detail__name', id: 'detail-name', tabindex: -1 }, eventTitle(e)),
        ),
        closeButton(ctx.onClose),
        h(
          'ul',
          { class: 'tags', 'aria-label': 'Labels' },
          ...earthSuperlativesOf(e.id, ctx.superlatives).map((k) =>
            h('li', { class: 'tag tag--select' }, EARTH_SUPERLATIVE_LABEL[k]),
          ),
          isHurricaneStrength(e) && h('li', { class: 'tag tag--hazard' }, 'Hurricane strength'),
          e.category === 'wildfire' && e.planned && h('li', { class: 'tag' }, 'Lit on purpose'),
        ),
      ),
      h('p', { class: 'detail__verdict' }, summary(e, ctx)),
      h('dl', { class: 'stats' }, ...stats(e, ctx)),
      e.category === 'wildfire' &&
        h(
          'p',
          { class: 'detail__live' },
          'Filed as ',
          h('span', { class: 'mono' }, e.name),
          e.place ? ` in ${e.place}, at ` : ' at ',
          h('span', { class: 'mono' }, formatLatLon(e)),
          '.',
        ),
      moves &&
        h(
          'p',
          { class: 'detail__live' },
          'At the time on the timeline: ',
          h('span', { class: 'mono', id: 'detail-live' }, liveLine(e, ctx.timeMs, ctx.units)),
          '.',
        ),
      h(
        'div',
        null,
        ...explainers(e, ctx),
        explainer(GLOSSARY.openEvent, 'What is an open event?'),
      ),
      h(
        'p',
        { class: 'detail__source' },
        h('a', { href: e.reportedBy.url, rel: 'noopener' }, `Report from the ${e.reportedBy.name}`),
        '. ',
        eonet && h('a', { href: eonet.url, rel: 'noopener' }, 'Collected by NASA EONET'),
        eonet && '.',
      ),
    ),
  );
}

export interface PhotoContext {
  units: UnitSystem;
  nowMs: number;
  index: number;
  count: number;
  freshness: Freshness;
  source: Source | undefined;
}

export function renderPhotoDetail(el: HTMLElement, photo: EarthPhoto, ctx: PhotoContext): void {
  const { nowMs } = ctx;
  const stale = nowMs > Date.parse(ctx.freshness.staleAfter) || !!ctx.freshness.fromDevice;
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
          h(
            'p',
            { class: 'eyebrow' },
            ctx.index === ctx.count - 1 ? 'Latest photo' : `Photo ${ctx.index + 1} of ${ctx.count}`,
          ),
          h(
            'h2',
            { class: 'detail__name', id: 'detail-name', tabindex: -1 },
            'The whole Earth, photographed',
          ),
        ),
      ),
      h(
        'p',
        { class: 'detail__verdict' },
        `A real photograph of the sunlit side of Earth, taken ${agoWords(photo.takenAt, nowMs)} by NASA\u2019s EPIC camera on the DSCOVR spacecraft. Nothing is drawn on it.`,
      ),
      h(
        'dl',
        { class: 'stats' },
        stat(
          'Taken',
          { value: formatTime(photo.takenAt), unit: zoneName(photo.takenAt) },
          formatDay(photo.takenAt),
          capital(agoWords(photo.takenAt, nowMs)),
        ),
        stat(
          'Camera distance',
          formatDistance(photo.distanceKm, ctx.units),
          'from the centre of the Earth',
          `${capital(timesMoonDistance(photo.distanceKm).text)}; the light took ${lightTime(photo.distanceKm).seconds.toFixed(1)} seconds to reach the camera`,
        ),
        stat(
          'Centre of the view',
          { value: formatLatLon({ lat: photo.centerLat, lon: photo.centerLon }), unit: '' },
          null,
          'The spot on Earth directly below the camera, where it was about midday',
        ),
        stat(
          'Photos here',
          { value: String(ctx.count), unit: ctx.count === 1 ? 'frame' : 'frames' },
          null,
          ctx.count > 1 ? 'Press play to watch Earth turn through them' : 'More arrive each day',
        ),
      ),
      h(
        'p',
        { class: stale ? 'freshness freshness--stale' : 'detail__live', id: 'photo-freshness' },
        stale
          ? 'The latest check for new photos has not come through, so newer ones may exist. Photo list as of '
          : 'Photo list as of ',
        h(
          'time',
          { datetime: ctx.freshness.fetchedAt },
          `${formatDateTime(ctx.freshness.fetchedAt)} ${zoneName()}`,
        ),
        '.',
      ),
      h('div', null, explainer(GLOSSARY.epicPhoto, 'Why is the latest photo not from today?')),
      ctx.source &&
        h(
          'p',
          { class: 'detail__source' },
          h('a', { href: ctx.source.url, rel: 'noopener' }, 'All EPIC photos at NASA'),
          `. Source: ${ctx.source.credit}.`,
        ),
    ),
  );
}
