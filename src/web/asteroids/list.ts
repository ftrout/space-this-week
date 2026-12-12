// The sortable list. It is also the keyboard path for choosing an asteroid
// and the whole experience when WebGL is unavailable.
import { formatLd } from '../../shared/headline.ts';
import {
  SUPERLATIVE_LABEL,
  superlativesOf,
  typicalDiameterM,
  type Superlatives,
} from '../../shared/superlatives.ts';
import type { Flyby } from '../../shared/types.ts';
import { formatSize, formatSpeed, quantityText, type UnitSystem } from '../../shared/units.ts';
import { h } from '../lib/dom.ts';
import { formatDateTime } from '../lib/time.ts';

export type SortKey = 'time' | 'distance' | 'size' | 'speed';

/** Time and distance sort ascending; size and speed put the biggest first. */
export function sortFlybys(flybys: readonly Flyby[], key: SortKey): Flyby[] {
  const by: Record<SortKey, (a: Flyby, b: Flyby) => number> = {
    time: (a, b) => a.approachAt.localeCompare(b.approachAt),
    distance: (a, b) => a.missKm - b.missKm,
    size: (a, b) => (typicalDiameterM(b) ?? -1) - (typicalDiameterM(a) ?? -1),
    speed: (a, b) => b.speedKms - a.speedKms,
  };
  return [...flybys].sort(by[key]);
}

export interface ListContext {
  units: UnitSystem;
  selectedId: string | null;
  superlatives: Superlatives;
  onSelect: (id: string) => void;
}

export const sizeText = (f: Flyby, units: UnitSystem): string =>
  f.diameterMinM === null || f.diameterMaxM === null
    ? 'size unknown'
    : quantityText(formatSize(f.diameterMinM, f.diameterMaxM, units));

function row(f: Flyby, ctx: ListContext): HTMLLIElement {
  const button = h(
    'button',
    {
      type: 'button',
      class: f.hazardous ? 'flyby flyby--hazard' : 'flyby',
      'data-id': f.id,
      'aria-pressed': String(f.id === ctx.selectedId),
    },
    h(
      'span',
      { class: 'flyby__name' },
      f.name,
      ...superlativesOf(f.id, ctx.superlatives).map((k) =>
        h('span', { class: 'tag' }, SUPERLATIVE_LABEL[k]),
      ),
      f.hazardous && h('span', { class: 'tag tag--hazard' }, 'Potentially hazardous'),
    ),
    h(
      'span',
      { class: 'flyby__distance' },
      `${formatLd(f.missLd)} LD`,
      h('span', { class: 'sr-only' }, ' (Moon distances) away'),
    ),
    h(
      'span',
      { class: 'flyby__meta' },
      `${formatDateTime(f.approachAt)} · ${sizeText(f, ctx.units)} · ${quantityText(formatSpeed(f.speedKms, ctx.units))}`,
    ),
  );
  button.addEventListener('click', () => ctx.onSelect(f.id));
  return h('li', null, button);
}

export function renderList(ul: HTMLElement, flybys: Flyby[], ctx: ListContext): void {
  ul.replaceChildren(...flybys.map((f) => row(f, ctx)));
}

/** Cheap update when only the selection changed. */
export function markSelected(ul: HTMLElement, selectedId: string | null): void {
  for (const button of ul.querySelectorAll<HTMLButtonElement>('.flyby')) {
    button.setAttribute('aria-pressed', String(button.dataset['id'] === selectedId));
  }
}
