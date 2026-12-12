// The symbol for each kind of event, as SVG. The same five shapes are drawn
// on the globe by the marker shader in scene.ts; keep the two in step.
import type { EarthEvent } from '../../shared/types.ts';
import { s } from '../lib/dom.ts';

export type IconKind = EarthEvent['category'] | 'planned';

export const iconKind = (e: Pick<EarthEvent, 'category' | 'planned'>): IconKind =>
  e.category === 'wildfire' && e.planned ? 'planned' : e.category;

/** The shape alone, centred on 0,0 and about 12 units across, for use inside any SVG. */
export function iconShape(kind: IconKind): SVGElement {
  switch (kind) {
    case 'storm':
      return s(
        'g',
        null,
        s('circle', { r: 5, class: 'event-icon--outline' }),
        s('circle', { r: 1.8 }),
      );
    case 'volcano':
      return s('polygon', { points: '0,-5.6 6.2,5.2 -6.2,5.2' });
    case 'iceberg':
      return s('polygon', { points: '0,-6.2 6.2,0 0,6.2 -6.2,0' });
    case 'wildfire':
      return s('rect', { x: -4.6, y: -4.6, width: 9.2, height: 9.2 });
    case 'planned':
      return s('rect', { x: -4, y: -4, width: 8, height: 8, class: 'event-icon--outline' });
  }
}

/** A small inline symbol for lists and the legend. Decorative: text sits next to it. */
export function eventIcon(kind: IconKind, hazard = false): SVGSVGElement {
  return s(
    'svg',
    {
      class: hazard ? 'event-icon event-icon--hazard' : 'event-icon',
      viewBox: '-8 -8 16 16',
      'aria-hidden': 'true',
    },
    iconShape(kind),
  );
}
