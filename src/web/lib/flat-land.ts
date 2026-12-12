// The land outlines as one SVG path on a plain latitude-longitude map, for
// the 2D views shown when WebGL is not available. Import this dynamically:
// it carries the map data.
import landTopology from 'world-atlas/land-110m.json';
import { decodeRings, splitAtMapEdge, type Topology } from './topo.ts';

/** SVG path data for the world's land on a map `width` by `height`. */
export function flatLandPath(width: number, height: number): string {
  const x = (lon: number): number => ((lon + 180) / 360) * width;
  const y = (lat: number): number => ((90 - lat) / 180) * height;
  return decodeRings(landTopology as unknown as Topology, 'land')
    .flatMap(splitAtMapEdge)
    .map(
      (ring) =>
        ring
          .map(([lon, lat], i) => `${i ? 'L' : 'M'}${x(lon).toFixed(1)} ${y(lat).toFixed(1)}`)
          .join('') + 'Z',
    )
    .join('');
}
