// The picture shown when WebGL is not available: a flat world map with the
// same markers. The list below carries the same data in full.
import landTopology from 'world-atlas/land-110m.json';
import { countByCategory, isHurricaneStrength } from '../../shared/earth.ts';
import type { EarthEvent } from '../../shared/types.ts';
import { h, s } from '../lib/dom.ts';
import { decodeRings, type Topology } from '../lib/topo.ts';
import { iconKind, iconShape } from './icons.ts';

const W = 720;
const H = 360;
const x = (lon: number): number => ((lon + 180) / 360) * W;
const y = (lat: number): number => ((90 - lat) / 180) * H;

let landPath: string | null = null;
function land(): string {
  landPath ??= decodeRings(landTopology as unknown as Topology, 'land')
    .map(
      (ring) =>
        ring
          .map(([lon, lat], i) => `${i ? 'L' : 'M'}${x(lon).toFixed(1)} ${y(lat).toFixed(1)}`)
          .join('') + 'Z',
    )
    .join('');
  return landPath;
}

export function renderFlatMap(
  el: HTMLElement,
  events: EarthEvent[],
  selectedId: string | null,
): void {
  const c = countByCategory(events);
  const svg = s(
    'svg',
    {
      viewBox: `0 0 ${W} ${H}`,
      role: 'img',
      'aria-label': `World map with ${events.length} markers: ${c.storm} severe storms, ${c.volcano} volcanoes, ${c.iceberg} icebergs and ${c.wildfire} fires. Each one is in the list of events.`,
    },
    s('rect', { class: 'flatmap__sea', width: W, height: H }),
    s('path', { class: 'flatmap__land', d: land(), 'fill-rule': 'evenodd' }),
  );
  // The selected marker is drawn last so it sits on top.
  const ordered = [...events].sort(
    (a, b) => Number(a.id === selectedId) - Number(b.id === selectedId),
  );
  for (const e of ordered) {
    const cls =
      e.id === selectedId
        ? 'flatmap__mark flatmap__mark--select event-icon'
        : isHurricaneStrength(e)
          ? 'flatmap__mark flatmap__mark--hazard event-icon'
          : 'flatmap__mark event-icon';
    svg.append(
      s(
        'g',
        {
          class: cls,
          transform: `translate(${x(e.lon).toFixed(1)} ${y(e.lat).toFixed(1)}) scale(${e.id === selectedId ? 1.5 : 1})`,
        },
        iconShape(iconKind(e)),
      ),
    );
  }
  el.replaceChildren(
    h(
      'p',
      { class: 'muted' },
      'The 3D globe is not available in this browser, so here are the same events on a flat map. Everything else is in the list.',
    ),
    svg,
  );
}
