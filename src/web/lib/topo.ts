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

/**
 * Land shapes for a filled flat map: as `splitAtMapEdge`, except that a ring
 * that goes right round a pole (Antarctica) is closed along the top or bottom
 * edge of the map, through the pole. Closed straight across, it left out
 * the land round the pole and drew a line from one side of the map to the other.
 */
export function landOnMap(ring: Ring): Ring[] {
  let turn = 0;
  ring.forEach(([lon], i) => {
    const step = ring[(i + 1) % ring.length]![0] - lon;
    turn += step > 180 ? step - 360 : step < -180 ? step + 360 : step;
  });
  const pieces = splitAtMapEdge(ring);
  if (Math.abs(turn) < 180 || pieces.length !== 1) return pieces;
  const piece = pieces[0]!;
  const first = piece[0]!;
  const last = piece.at(-1)!;
  const edge = last[0] < 0 ? -180 : 180;
  const pole = ring.reduce((sum, [, lat]) => sum + lat, 0) < 0 ? -90 : 90;
  return [[...piece, [edge, last[1]], [edge, pole], [-edge, pole], [-edge, first[1]]]];
}

/**
 * Cut a ring where it steps from one side of the map to the other (Fiji and
 * the far east of Russia straddle 180 degrees), so no line is drawn straight
 * across the world between the two halves.
 */
export function splitAtMapEdge(ring: Ring): Ring[] {
  const jumps: number[] = [];
  ring.forEach(([lon], i) => {
    const [next] = ring[(i + 1) % ring.length]!;
    if (Math.abs(next - lon) > 180) jumps.push(i);
  });
  if (jumps.length === 0) return [ring];
  // Start just after a jump, so every piece is one unbroken run.
  const start = jumps[0]! + 1;
  const turned = [...ring.slice(start), ...ring.slice(0, start)];
  const pieces: Ring[] = [];
  let piece: Ring = [];
  turned.forEach((point, i) => {
    piece.push(point);
    const [next] = turned[(i + 1) % turned.length]!;
    if (Math.abs(next - point[0]) > 180) {
      pieces.push(piece);
      piece = [];
    }
  });
  if (piece.length) pieces.push(piece);
  return pieces.filter((p) => p.length > 1);
}
