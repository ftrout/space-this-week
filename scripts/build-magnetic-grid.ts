// Rebuilds src/shared/magnetic-grid.ts: magnetic latitude on a grid of the
// whole Earth, worked out from the International Geomagnetic Reference Field.
//
//   node scripts/build-magnetic-grid.ts [--epoch 2027] [--check]
//
// Why: where aurora can be seen depends on magnetic latitude, not the latitude
// on a map. Treating Earth as a simple tilted bar magnet gets it wrong by 3 to
// 5 degrees over Europe, which is the difference between "possible tonight"
// and "not a chance". So for each grid point we follow the real field line up
// to its highest point (its apex) and turn that height into a latitude, the
// way "corrected geomagnetic" and "apex" coordinates are defined.
//
// Makes one request, to NOAA's copy of the IGRF-14 coefficients (public).
// `--check` also prints our values beside published ones for a few stations.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SOURCE = 'https://www.ngdc.noaa.gov/IAGA/vmod/coeffs/igrf14coeffs.txt';
const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const EPOCH = Number(arg('--epoch') ?? 2027);
const LAT_STEP = 5;
const LON_STEP = 10;
/** IGRF reference radius, km. */
const A = 6371.2;
const N = 13;
const DEG = Math.PI / 180;

// --- Coefficients -----------------------------------------------------------

const text = await (await fetch(SOURCE, { signal: AbortSignal.timeout(30_000) })).text();
const lines = text.split('\n').filter((l) => l.trim() && !l.startsWith('#'));
const header = lines
  .find((l) => l.startsWith('g/h'))!
  .trim()
  .split(/\s+/);
/** Epochs in the file: 1900.0 ... 2025.0, then the yearly change after 2025. */
const years = header.slice(3, -1).map(Number);
const g: number[][] = Array.from({ length: N + 1 }, () => new Array<number>(N + 1).fill(0));
const h: number[][] = Array.from({ length: N + 1 }, () => new Array<number>(N + 1).fill(0));
for (const line of lines) {
  const p = line.trim().split(/\s+/);
  if (p[0] !== 'g' && p[0] !== 'h') continue;
  const n = Number(p[1]);
  const m = Number(p[2]);
  const values = p.slice(3).map(Number);
  const change = values.at(-1)!;
  const series = values.slice(0, -1);
  let value: number;
  if (EPOCH >= years.at(-1)!) {
    value = series.at(-1)! + (EPOCH - years.at(-1)!) * change;
  } else {
    const i = Math.max(
      0,
      years.findLastIndex((y) => y <= EPOCH),
    );
    const t = (EPOCH - years[i]!) / (years[i + 1]! - years[i]!);
    value = series[i]! + t * (series[i + 1]! - series[i]!);
  }
  (p[0] === 'g' ? g : h)[n]![m] = value;
}

// --- The field --------------------------------------------------------------

type Vec = [number, number, number];

/** Field at a point given in Earth-centred x, y, z (km); returns x, y, z components (nT). */
function field([x, y, z]: Vec): Vec {
  const r = Math.hypot(x, y, z);
  const c = z / r; // cos(colatitude)
  const s = Math.max(1e-10, Math.hypot(x, y) / r);
  const phi = Math.atan2(y, x);

  // Schmidt semi-normalised Legendre functions and their colatitude derivatives.
  const P: number[][] = Array.from({ length: N + 1 }, () => new Array<number>(N + 1).fill(0));
  const dP: number[][] = Array.from({ length: N + 1 }, () => new Array<number>(N + 1).fill(0));
  P[0]![0] = 1;
  for (let n = 1; n <= N; n++) {
    const k = n === 1 ? 1 : Math.sqrt(1 - 1 / (2 * n));
    P[n]![n] = k * s * P[n - 1]![n - 1]!;
    dP[n]![n] = k * (s * dP[n - 1]![n - 1]! + c * P[n - 1]![n - 1]!);
    for (let m = 0; m < n; m++) {
      const root = Math.sqrt(n * n - m * m);
      const prev = n >= 2 ? Math.sqrt((n - 1) ** 2 - m * m) : 0;
      const p2 = n >= 2 ? P[n - 2]![m]! : 0;
      const d2 = n >= 2 ? dP[n - 2]![m]! : 0;
      P[n]![m] = ((2 * n - 1) * c * P[n - 1]![m]! - prev * p2) / root;
      dP[n]![m] = ((2 * n - 1) * (c * dP[n - 1]![m]! - s * P[n - 1]![m]!) - prev * d2) / root;
    }
  }

  let br = 0;
  let bt = 0;
  let bp = 0;
  for (let n = 1; n <= N; n++) {
    const scale = (A / r) ** (n + 2);
    for (let m = 0; m <= n; m++) {
      const cos = Math.cos(m * phi);
      const sin = Math.sin(m * phi);
      const gh = g[n]![m]! * cos + h[n]![m]! * sin;
      br += (n + 1) * scale * gh * P[n]![m]!;
      bt -= scale * gh * dP[n]![m]!;
      bp += (scale * m * (g[n]![m]! * sin - h[n]![m]! * cos) * P[n]![m]!) / s;
    }
  }
  // Spherical (r, theta, phi) components to x, y, z.
  const cp = Math.cos(phi);
  const sp = Math.sin(phi);
  return [
    br * s * cp + bt * c * cp - bp * sp,
    br * s * sp + bt * c * sp + bp * cp,
    br * c - bt * s,
  ];
}

const fromLatLon = (lat: number, lon: number, r = A): Vec => [
  r * Math.cos(lat * DEG) * Math.cos(lon * DEG),
  r * Math.cos(lat * DEG) * Math.sin(lon * DEG),
  r * Math.sin(lat * DEG),
];

/** Beyond this the field line is "open" for our purposes: the polar cap. */
const MAX_RADII = 60;

/**
 * Magnetic (apex) latitude of a point on the ground, degrees, negative in the
 * magnetic south: follow the field line outwards to its highest point at
 * radius R, then latitude = acos(sqrt(ground radius / R)).
 */
function magneticLatitude(lat: number, lon: number): number {
  let p = fromLatLon(lat, lon);
  const b0 = field(p);
  // The field points into the ground in the magnetic north and out of it in the south.
  const outward = b0[0] * p[0] + b0[1] * p[1] + b0[2] * p[2] > 0 ? 1 : -1;
  const direction = (q: Vec): Vec => {
    const b = field(q);
    const size = Math.hypot(...b) * outward;
    return [b[0] / size, b[1] / size, b[2] / size];
  };
  let top = A;
  for (let i = 0; i < 20_000; i++) {
    const r = Math.hypot(...p);
    const step = 0.004 * r;
    // Fourth-order Runge-Kutta along the field line.
    const k1 = direction(p);
    const k2 = direction([
      p[0] + (step / 2) * k1[0],
      p[1] + (step / 2) * k1[1],
      p[2] + (step / 2) * k1[2],
    ]);
    const k3 = direction([
      p[0] + (step / 2) * k2[0],
      p[1] + (step / 2) * k2[1],
      p[2] + (step / 2) * k2[2],
    ]);
    const k4 = direction([p[0] + step * k3[0], p[1] + step * k3[1], p[2] + step * k3[2]]);
    const next: Vec = [
      p[0] + (step / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
      p[1] + (step / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]),
      p[2] + (step / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]),
    ];
    const rNext = Math.hypot(...next);
    if (rNext <= r) break; // over the top
    top = rNext;
    p = next;
    if (top > MAX_RADII * A) break;
  }
  const latitude = Math.acos(Math.sqrt(Math.min(1, A / top))) / DEG;
  return -outward * latitude;
}

// --- Checks -----------------------------------------------------------------

if (process.argv.includes('--check')) {
  // Where a compass needle points straight down. BGS, IGRF-14, 2025.0: 85.73 N, 138.65 E.
  const horizontal = (lat: number, lon: number): number => {
    const p = fromLatLon(lat, lon);
    const b = field(p);
    const radial = (b[0] * p[0] + b[1] * p[1] + b[2] * p[2]) / A;
    return Math.sqrt(Math.max(0, Math.hypot(...b) ** 2 - radial ** 2));
  };
  console.log(
    `epoch ${EPOCH}: horizontal field at the 2025 north dip pole ${horizontal(85.73, 138.65).toFixed(0)} nT, ` +
      `one degree away ${horizontal(84.73, 138.65).toFixed(0)} nT (the first should be near zero for epoch 2025)`,
  );
  // Corrected geomagnetic latitude for 2001, from the IMAGE magnetometer network's station list.
  // https://space.fmi.fi/image/www/index.php?page=stations
  const stations: [string, number, number, number][] = [
    ['Ny Alesund', 78.92, 11.95, 75.25],
    ['Tromso', 69.66, 18.94, 66.64],
    ['Kiruna', 67.84, 20.42, 64.69],
    ['Sodankyla', 67.37, 26.63, 63.92],
    ['Oulujarvi', 64.52, 27.23, 60.99],
    ['Nurmijarvi', 60.5, 24.65, 56.89],
    ['Uppsala', 59.9, 17.35, 56.51],
    ['Tartu', 58.26, 26.46, 54.47],
    ['Wingst', 53.74, 9.07, 50.01],
    ['Niemegk', 52.07, 12.68, 47.96],
    ['Hel', 54.61, 18.82, 50.7],
  ];
  for (const [name, lat, lon, published] of stations) {
    const ours = magneticLatitude(lat, lon);
    console.log(
      `${name.padEnd(12)} ours ${ours.toFixed(2)}  published (2001) ${published}  diff ${(ours - published).toFixed(2)}`,
    );
  }
}

// --- The grid ---------------------------------------------------------------

const rows: string[] = [];
for (let lat = 90; lat >= -90; lat -= LAT_STEP) {
  const row: number[] = [];
  for (let lon = -180; lon < 180; lon += LON_STEP) {
    row.push(Math.round(magneticLatitude(lat, lon) * 10));
  }
  rows.push(row.join(','));
}

const out = `// Generated by scripts/build-magnetic-grid.ts. Do not edit by hand.
// Magnetic latitude (the latitude of a point's magnetic field line, "apex" or
// "corrected geomagnetic" latitude) for ${EPOCH}, from the 14th International
// Geomagnetic Reference Field: ${SOURCE}
// Rows run from 90 N to 90 S every ${LAT_STEP} degrees; columns from 180 W to 170 E
// every ${LON_STEP} degrees. Values are tenths of a degree, negative in the magnetic south.
export const MAGNETIC_GRID = {
  latStep: ${LAT_STEP},
  lonStep: ${LON_STEP},
  epoch: ${EPOCH},
  source: '${SOURCE}',
  rows: \`
${rows.join('\n')}
\`,
} as const;
`;
if (!process.argv.includes('--dry')) {
  writeFileSync(fileURLToPath(new URL('../src/shared/magnetic-grid.ts', import.meta.url)), out);
}
console.log(`grid for ${EPOCH}: ${rows.length} rows, ${out.length} bytes`);
