// The picture shown when WebGL is not available: every flyby as a dot on a
// log-scale distance axis. The list below carries the same data in full.
import { formatLd } from '../../shared/headline.ts';
import type { Flyby } from '../../shared/types.ts';
import { h, s } from '../lib/dom.ts';

const W = 640;
const H = 150;
const PAD = 28;
const AXIS_Y = 112;
const MIN_LD = 0.1;
const MAX_LD = 300;

const x = (ld: number): number =>
  PAD +
  ((Math.log10(Math.max(MIN_LD, ld)) - Math.log10(MIN_LD)) /
    (Math.log10(MAX_LD) - Math.log10(MIN_LD))) *
    (W - 2 * PAD);

export function renderStrip(el: HTMLElement, flybys: Flyby[], selectedId: string | null): void {
  const closest = flybys.reduce<Flyby | null>((a, f) => (!a || f.missKm < a.missKm ? f : a), null);
  const svg = s('svg', {
    viewBox: `0 0 ${W} ${H}`,
    role: 'img',
    'aria-label': `Miss distances of ${flybys.length} asteroids on a log scale from ${MIN_LD} to ${MAX_LD} Moon distances. The closest is ${closest ? `${closest.name} at ${formatLd(closest.missLd)}` : 'none'}.`,
  });
  svg.append(s('line', { class: 'strip__axis', x1: PAD, x2: W - PAD, y1: AXIS_Y, y2: AXIS_Y }));
  for (const ld of [0.1, 1, 10, 100]) {
    svg.append(
      s('line', { class: 'strip__axis', x1: x(ld), x2: x(ld), y1: AXIS_Y - 4, y2: AXIS_Y + 4 }),
      s(
        'text',
        { x: x(ld), y: AXIS_Y + 20, 'text-anchor': 'middle' },
        ld === 1 ? '1 LD (Moon)' : `${ld} LD`,
      ),
    );
  }
  // Stack dots that would overlap.
  const columns = new Map<number, number>();
  for (const f of [...flybys].sort((a, b) => a.missKm - b.missKm)) {
    const cx = Math.round(x(f.missLd) / 7) * 7;
    const level = columns.get(cx) ?? 0;
    columns.set(cx, level + 1);
    const cls =
      f.id === selectedId
        ? 'strip__dot strip__dot--select'
        : f.hazardous
          ? 'strip__dot strip__dot--hazard'
          : 'strip__dot';
    svg.append(s('circle', { class: cls, cx, cy: AXIS_Y - 10 - level * 7, r: 3 }));
  }
  el.replaceChildren(
    h(
      'p',
      { class: 'muted' },
      'The 3D view is not available in this browser, so here is how close each asteroid comes, on a log scale. Everything else is in the list.',
    ),
    svg,
  );
}
