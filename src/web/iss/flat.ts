// The picture shown when WebGL is not available: a flat world map with night
// shaded, the station, its path for the lap before and after, the edge of
// what the crew can see, and the visitor's place. It follows the timeline,
// and the panel carries the same numbers.
import { circleAround, terminatorLatitudeDeg, type LatLon } from '../../shared/geo.ts';
import { h, s } from '../lib/dom.ts';
import type { IssFrame } from './scene.ts';

const W = 720;
const H = 360;
const mx = (lon: number): number => ((lon + 180) / 360) * W;
const my = (lat: number): number => ((90 - lat) / 180) * H;

/**
 * A path through points on the map. Where it runs off one side and comes back
 * on the other, the line is broken instead of drawn straight across the world.
 * The orbit is an open line, so this rather than `splitAtMapEdge`, which reads
 * its points as a closed ring and would join the path's end to its start.
 */
function pathThrough(points: readonly LatLon[], close = false): string {
  let d = '';
  let previous: LatLon | null = null;
  const all = close && points[0] ? [...points, points[0]] : points;
  for (const p of all) {
    const jump = previous !== null && Math.abs(p.lon - previous.lon) > 180;
    d += `${previous === null || jump ? 'M' : 'L'}${mx(p.lon).toFixed(1)} ${my(p.lat).toFixed(1)}`;
    previous = p;
  }
  return d;
}

/** The night side as one shape: under the edge of night, out to the dark pole. */
function nightPath(sun: LatLon): string {
  const darkPole = sun.lat >= 0 ? -90 : 90;
  let d = `M0 ${my(darkPole)}`;
  for (let lon = -180; lon <= 180; lon += 3) {
    d += `L${mx(lon).toFixed(1)} ${my(terminatorLatitudeDeg(lon, sun)).toFixed(1)}`;
  }
  return `${d}L${W} ${my(darkPole)}Z`;
}

let landPath: string | null = null;

export async function renderIssMap(
  el: HTMLElement,
  frame: IssFrame,
  place: LatLon,
  placeName: string,
  where: string,
): Promise<void> {
  // The map outlines are only downloaded when the 3D globe cannot be shown.
  landPath ??= (await import('../lib/flat-land.ts')).flatLandPath(W, H);
  const { station } = frame;
  const x = mx(station.lon);
  const y = my(station.lat);
  const svg = s(
    'svg',
    {
      viewBox: `0 0 ${W} ${H}`,
      role: 'img',
      'aria-label': `World map with night shaded. The space station is ${where}, ${station.sunlit ? 'in sunlight' : 'in Earth\u2019s shadow'}. A bright line shows its path for the next lap, a faint line the lap before, a dashed ring the edge of what the crew can see, and a ring marks ${placeName}.`,
    },
    s('rect', { class: 'flatmap__sea', width: W, height: H }),
    s('path', { class: 'flatmap__land', d: landPath, 'fill-rule': 'evenodd' }),
    s('path', { class: 'issmap__night', d: nightPath(frame.sun) }),
    s('path', { class: 'issmap__track issmap__track--past', d: pathThrough(frame.past) }),
    s('path', { class: 'issmap__track', d: pathThrough(frame.next) }),
    s('path', {
      class: 'issmap__ring',
      d: pathThrough(circleAround(station, frame.horizonDeg), true),
    }),
    s('circle', { class: 'issmap__place', cx: mx(place.lon), cy: my(place.lat), r: 7 }),
    s('circle', { class: 'issmap__place-dot', cx: mx(place.lon), cy: my(place.lat), r: 2 }),
    s('circle', {
      class: 'issmap__station',
      'data-light': station.sunlit ? 'sun' : 'shadow',
      cx: x,
      cy: y,
      r: 5,
    }),
    s(
      'text',
      {
        class: 'issmap__label',
        x: x > W - 60 ? x - 10 : x + 10,
        y: y + 4,
        'text-anchor': x > W - 60 ? 'end' : 'start',
      },
      'ISS',
    ),
  );
  const note = el.querySelector('p');
  const old = el.querySelector('svg');
  if (note && old) old.replaceWith(svg);
  else {
    el.replaceChildren(
      h(
        'p',
        { class: 'muted' },
        'The 3D globe is not available in this browser, so here is the same thing on a flat map: the shaded part is night, the bright line is the station\u2019s path for the next lap, the dashed ring is the edge of what the crew can see, and the coloured ring is your place.',
      ),
      svg,
    );
  }
}
