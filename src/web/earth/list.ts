// The list of open events, grouped by kind. It is also the keyboard path for
// choosing an event and the whole experience when WebGL is unavailable.
import {
  CATEGORY_LABEL,
  CATEGORY_ORDER,
  EARTH_SUPERLATIVE_LABEL,
  earthSuperlativesOf,
  eventTitle,
  isHurricaneStrength,
  sortEvents,
  type EarthSuperlatives,
} from '../../shared/earth.ts';
import type { EarthEvent, EventCategory } from '../../shared/types.ts';
import { formatArea, formatWind, quantityText, type UnitSystem } from '../../shared/units.ts';
import { h } from '../lib/dom.ts';
import { formatDate, formatMonthDay } from '../lib/time.ts';
import { eventIcon, iconKind } from './icons.ts';

export type Filter = EventCategory | 'all';

export interface ListContext {
  units: UnitSystem;
  filter: Filter;
  selectedId: string | null;
  superlatives: EarthSuperlatives;
  onSelect: (id: string) => void;
}

/** The one number a row leads with: wind for a storm, area for ice and fire. */
export function headlineFigure(e: EarthEvent, units: UnitSystem): string {
  if (e.category === 'storm' && e.windKmh !== null) {
    return quantityText(formatWind(e.windKmh, units));
  }
  if (e.areaKm2 !== null) return quantityText(formatArea(e.areaKm2, units));
  return '';
}

/** Events that began long ago get a year: "since Jan 27, 2023". */
const since = (e: EarthEvent): string =>
  Date.parse(e.updatedAt) - Date.parse(e.startedAt) > 300 * 86_400_000
    ? formatDate(e.startedAt)
    : formatMonthDay(e.startedAt);

function meta(e: EarthEvent): string {
  switch (e.category) {
    case 'storm':
      return `Tracked since ${since(e)} · latest report ${formatMonthDay(e.updatedAt)}`;
    case 'iceberg':
      return `Tracked since ${since(e)} · latest position ${formatMonthDay(e.updatedAt)}`;
    case 'volcano':
      return `Reported ${formatMonthDay(e.startedAt)}`;
    case 'wildfire':
      return `Reported ${formatMonthDay(e.startedAt)} · ${e.name}`;
  }
}

function row(e: EarthEvent, ctx: ListContext): HTMLLIElement {
  const strong = isHurricaneStrength(e);
  const button = h(
    'button',
    {
      type: 'button',
      class: 'entry entry--icon',
      'data-id': e.id,
      'data-category': e.category,
      'aria-pressed': String(e.id === ctx.selectedId),
    },
    h(
      'span',
      { class: 'entry__name' },
      eventIcon(iconKind(e), strong),
      eventTitle(e),
      ...earthSuperlativesOf(e.id, ctx.superlatives).map((k) =>
        h('span', { class: 'tag' }, EARTH_SUPERLATIVE_LABEL[k]),
      ),
      strong && h('span', { class: 'tag tag--hazard' }, 'Hurricane strength'),
    ),
    h('span', { class: 'entry__figure' }, headlineFigure(e, ctx.units)),
    h('span', { class: 'entry__meta' }, meta(e)),
  );
  button.addEventListener('click', () => ctx.onSelect(e.id));
  return h('li', null, button);
}

export function renderEventList(ul: HTMLElement, events: EarthEvent[], ctx: ListContext): void {
  const sorted = sortEvents(events);
  const items: HTMLLIElement[] = [];
  for (const category of CATEGORY_ORDER) {
    if (ctx.filter !== 'all' && ctx.filter !== category) continue;
    const group = sorted.filter((e) => e.category === category);
    if (group.length === 0) continue;
    // With everything showing, a small heading separates the kinds.
    if (ctx.filter === 'all') {
      items.push(
        h(
          'li',
          { class: 'listing__group', role: 'presentation' },
          `${CATEGORY_LABEL[category].many} · ${group.length}`,
        ),
      );
    }
    items.push(...group.map((e) => row(e, ctx)));
  }
  ul.replaceChildren(...items);
}

/** Cheap update when only the selection changed. */
export function markSelected(ul: HTMLElement, selectedId: string | null): void {
  for (const button of ul.querySelectorAll<HTMLButtonElement>('.entry')) {
    button.setAttribute('aria-pressed', String(button.dataset['id'] === selectedId));
  }
}
