// Earth's surface as a canvas: land outlines from Natural Earth (public
// domain, via the `world-atlas` package) drawn in the site's own palette.
// No photo to download, and it stays crisp at any size.
import landTopology from 'world-atlas/land-110m.json';
import { decodeRings, type Topology } from './topo.ts';

export interface EarthColors {
  ocean: string;
  land: string;
  coast: string;
}

/** An equirectangular map: longitude -180..180 across, latitude 90..-90 down. */
export function drawEarthTexture(colors: EarthColors, width = 2048): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = width / 2;
  const ctx = canvas.getContext('2d')!;
  const x = (lon: number) => ((lon + 180) / 360) * canvas.width;
  const y = (lat: number) => ((90 - lat) / 180) * canvas.height;

  ctx.fillStyle = colors.ocean;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Faint lines of latitude and longitude every 30 degrees.
  ctx.strokeStyle = colors.land;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let lon = -180; lon <= 180; lon += 30) {
    ctx.moveTo(x(lon), 0);
    ctx.lineTo(x(lon), canvas.height);
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    ctx.moveTo(0, y(lat));
    ctx.lineTo(canvas.width, y(lat));
  }
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.beginPath();
  for (const ring of decodeRings(landTopology as unknown as Topology, 'land')) {
    ring.forEach(([lon, lat], i) => (i ? ctx.lineTo(x(lon), y(lat)) : ctx.moveTo(x(lon), y(lat))));
    ctx.closePath();
  }
  ctx.fillStyle = colors.land;
  ctx.fill('evenodd');
  ctx.strokeStyle = colors.coast;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  return canvas;
}
