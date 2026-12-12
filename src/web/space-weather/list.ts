// The week's eruptions, newest first. It is also the keyboard path for
// choosing one and holds every number when the 3D view is not available.
import { canDraw } from '../../shared/cme-motion.ts';
import { cmeSpeedClass } from '../../shared/compare.ts';
import {
  EARTH_IMPACT_LABEL,
  reachesEarth,
  spaceSuperlativesOf,
  type SpaceSuperlative,
} from '../../shared/space-weather.ts';
import type { Eruption } from '../../shared/types.ts';
import { formatSpeed, quantityText, type UnitSystem } from '../../shared/units.ts';
import { h } from '../lib/dom.ts';
import { formatDateTime } from '../lib/time.ts';

export interface ListContext {
  units: UnitSystem;
  selectedId: string | null;
  superlatives: Record<SpaceSuperlative, Eruption | null>;
  onSelect: (id: string) => void;
}

function meta(e: Eruption): string {
  const parts = [EARTH_IMPACT_LABEL[e.earth]];
  if (e.halfAngleDeg !== null) parts.push(`${Math.round(e.halfAngleDeg * 2)}\u00b0 wide`);
  if (e.speedKms !== null) parts.push(`${cmeSpeedClass(e.speedKms).letter} class`);
  if (!canDraw(e)) parts.push('direction not measured');
  return parts.join(' \u00b7 ');
}

function row(e: Eruption, ctx: ListContext): HTMLLIElement {
  const button = h(
    'button',
    {
      type: 'button',
      class: reachesEarth(e) ? 'entry' : 'entry entry--dim',
      'data-id': e.id,
      'aria-pressed': String(e.id === ctx.selectedId),
    },
    h(
      'span',
      { class: 'entry__name' },
      h('span', { class: 'entry__when' }, formatDateTime(e.startAt)),
      ...spaceSuperlativesOf(e, ctx.superlatives).map((label) =>
        h('span', { class: 'tag' }, label),
      ),
    ),
    h(
      'span',
      { class: 'entry__figure' },
      e.speedKms !== null ? quantityText(formatSpeed(e.speedKms, ctx.units)) : '',
    ),
    h('span', { class: 'entry__meta' }, meta(e)),
  );
  button.addEventListener('click', () => ctx.onSelect(e.id));
  return h('li', null, button);
}

export function renderEruptionList(ul: HTMLElement, eruptions: Eruption[], ctx: ListContext): void {
  const newestFirst = [...eruptions].sort((a, b) => b.startAt.localeCompare(a.startAt));
  ul.replaceChildren(...newestFirst.map((e) => row(e, ctx)));
}

/** Cheap update when only the selection changed. */
export function markSelected(ul: HTMLElement, selectedId: string | null): void {
  for (const button of ul.querySelectorAll<HTMLButtonElement>('.entry')) {
    button.setAttribute('aria-pressed', String(button.dataset['id'] === selectedId));
  }
}
