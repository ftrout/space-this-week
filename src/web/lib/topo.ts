// A minimal TopoJSON decoder: just enough to turn the Natural Earth land
// file from the `world-atlas` package into rings of [longitude, latitude].
// Format: https://github.com/topojson/topojson-specification

export interface Topology {
  transform: { scale: number[]; translate: number[] };
  arcs: number[][][];
  objects: Record<string, { geometries: { type: string; arcs: unknown }[] }>;
}

export type Ring = [lon: number, lat: number][];

/** Every polygon ring (outlines and holes) of one object in the topology. */
export function decodeRings(topology: Topology, objectName: string): Ring[] {
  const [sx = 1, sy = 1] = topology.transform.scale;
  const [tx = 0, ty = 0] = topology.transform.translate;

  // Arcs are delta-encoded integer coordinates.
  const arcs: Ring[] = topology.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx = 0, dy = 0]) => {
      x += dx;
      y += dy;
      return [x * sx + tx, y * sy + ty];
    });
  });

  // A ring is a chain of arcs; a negative index means "that arc, reversed".
  const ring = (indexes: number[]): Ring => {
    const out: Ring = [];
    for (const i of indexes) {
      const arc = i >= 0 ? arcs[i]! : [...arcs[~i]!].reverse();
      out.push(...(out.length ? arc.slice(1) : arc));
    }
    return out;
  };

  const rings: Ring[] = [];
  for (const geometry of topology.objects[objectName]?.geometries ?? []) {
    const polygons =
      geometry.type === 'MultiPolygon'
        ? (geometry.arcs as number[][][])
        : geometry.type === 'Polygon'
          ? [geometry.arcs as number[][]]
          : [];
    for (const polygon of polygons) for (const indexes of polygon) rings.push(ring(indexes));
  }
  return rings;
}
