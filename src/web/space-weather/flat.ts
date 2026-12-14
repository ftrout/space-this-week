// The pictures shown when WebGL is not available: the Sun to Earth view from
// straight above, and the aurora zone on a flat world map. Both follow the
// timeline, and the panel carries the same data in full.
import {
  AURORA_BAND_DEG,
  auroraEdgeDeg,
  HORIZON_REACH_DEG,
  magneticLatitudeLine,
} from '../../shared/aurora.ts';
import { canDraw, eruptionDistanceAu } from '../../shared/cme-motion.ts';
import { ORBITS } from '../../shared/compare.ts';
import type { LatLon } from '../../shared/geo.ts';
import { formatKp, reachesEarth } from '../../shared/space-weather.ts';
import type { Eruption } from '../../shared/types.ts';
import { h, s } from '../lib/dom.ts';

const DEG = Math.PI / 180;

// --- Sun to Earth, seen from above the Sun's north pole -----------------------
const SIZE = 360;
const C = SIZE / 2;
/** Pixels per astronomical unit: Earth's orbit nearly fills the picture. */
const AU = 150;
const SHOWN_TO_AU = 1.12;

export function renderSunDiagram(
  el: HTMLElement,
  eruptions: Eruption[],
  timeMs: number,
  selectedId: string | null,
): void {
  const drawn = eruptions.filter(canDraw);
  const inView = drawn.filter((e) => {
    const au = eruptionDistanceAu(e, timeMs);
    return au !== null && au <= SHOWN_TO_AU;
  });
  const svg = s(
    'svg',
    {
      viewBox: `0 0 ${SIZE} ${SIZE}`,
      role: 'img',
      'aria-label': `Diagram from above: the Sun in the middle, Earth on the right, and ${inView.length} of this week\u2019s eruptions between them at the time on the timeline. Each one is in the list of eruptions.`,
    },
    ...ORBITS.rings
      .filter((ring) => ring.au <= SHOWN_TO_AU)
      .map((ring) => s('circle', { class: 'flat__orbit', cx: C, cy: C, r: ring.au * AU })),
    s('line', { class: 'flat__orbit', x1: C, y1: C, x2: C + AU, y2: C }),
    s('circle', { class: 'flat__body', cx: C, cy: C, r: 7 }),
    s('text', { class: 'flat__label', x: C, y: C - 12, 'text-anchor': 'middle' }, 'Sun'),
    s('circle', { class: 'flat__body', cx: C + AU, cy: C, r: 3.5 }),
    s('text', { class: 'flat__label', x: C + AU, y: C - 9, 'text-anchor': 'middle' }, 'Earth'),
  );
  // The selected shell is drawn last so it sits on top.
  const ordered = [...inView].sort(
    (a, b) => Number(a.id === selectedId) - Number(b.id === selectedId),
  );
  for (const e of ordered) {
    const r = eruptionDistanceAu(e, timeMs)! * AU * Math.cos(e.latDeg! * DEG);
    // West of the Sun-Earth line is up in this picture.
    const point = (lonDeg: number): string =>
      `${(C + r * Math.cos(lonDeg * DEG)).toFixed(1)} ${(C - r * Math.sin(lonDeg * DEG)).toFixed(1)}`;
    const half = Math.min(89, e.halfAngleDeg ?? 20);
    const cls =
      e.id === selectedId
        ? 'flat__shell flat__shell--select'
        : reachesEarth(e)
          ? 'flat__shell flat__shell--bright'
          : 'flat__shell';
    svg.append(
      s('path', {
        class: cls,
        d: `M${point(e.lonDeg! - half)} A${r.toFixed(1)} ${r.toFixed(1)} 0 0 0 ${point(e.lonDeg! + half)}`,
      }),
    );
  }
  el.replaceChildren(
    h(
      'p',
      { class: 'muted' },
      'The 3D view is not available in this browser, so here is the same thing from straight above. Each arc is the leading edge of one eruption; everything else is in the list.',
    ),
    svg,
  );
}

// --- The aurora zone on a flat map ---------------------------------------------
const W = 720;
const H = 360;
const mx = (lon: number): number => ((lon + 180) / 360) * W;
const my = (lat: number): number => ((90 - lat) / 180) * H;
const along = (points: LatLon[]): string =>
  points.map((p) => `${mx(p.lon).toFixed(1)} ${my(p.lat).toFixed(1)}`).join(' L');

let landPath: string | null = null;

export async function renderAuroraMap(
  el: HTMLElement,
  kp: number | null,
  place: LatLon,
  placeName: string,
  /** Asked once the outlines are in: false when a newer picture was asked for meanwhile. */
  wanted: () => boolean = () => true,
): Promise<void> {
  // The map outlines are only downloaded when the 3D globe cannot be shown.
  landPath ??= (await import('../lib/flat-land.ts')).flatLandPath(W, H);
  if (!wanted()) return;
  const svg = s(
    'svg',
    {
      viewBox: `0 0 ${W} ${H}`,
      role: 'img',
      'aria-label':
        kp === null
          ? `World map with a marker at ${placeName}. There is no Kp value for the time on the timeline.`
          : `World map showing the aurora zone as a band around each pole for Kp ${formatKp(kp)}, and a marker at ${placeName}. The answer for tonight is in the aurora panel.`,
    },
    s('rect', { class: 'flatmap__sea', width: W, height: H }),
    s('path', { class: 'flatmap__land', d: landPath, 'fill-rule': 'evenodd' }),
  );
  if (kp !== null) {
    const edge = auroraEdgeDeg(kp);
    for (const south of [false, true]) {
      // The lines run west to east; close each across the map's right edge.
      const closed = (magLat: number): LatLon[] => {
        const line = magneticLatitudeLine(magLat, south);
        return [...line, { lat: line[0]!.lat, lon: 180 }];
      };
      const outer = closed(edge);
      const inner = closed(edge + AURORA_BAND_DEG);
      svg.append(
        s('path', {
          class: 'flat__band',
          d: `M${along(outer)} L${along([...inner].reverse())}Z`,
        }),
        s('path', { class: 'flat__reach', d: `M${along(closed(edge - HORIZON_REACH_DEG))}` }),
      );
    }
  }
  svg.append(
    s('circle', { class: 'flat__place', cx: mx(place.lon), cy: my(place.lat), r: 7 }),
    s('circle', { class: 'flat__place-dot', cx: mx(place.lon), cy: my(place.lat), r: 2 }),
  );
  el.replaceChildren(
    h(
      'p',
      { class: 'muted' },
      'The 3D globe is not available in this browser, so here is the aurora zone on a flat map: the bright band is the zone, the dashed line is how far away it may be seen low on the horizon, and the ring is your place.',
    ),
    svg,
  );
}
