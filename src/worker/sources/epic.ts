// NASA EPIC (full-disc Earth photos from the DSCOVR spacecraft).
// Fields we depend on are documented in test/fixtures/FIELDS.md.
import { z } from 'zod';
import type { Source } from '../../shared/types.ts';
import { MAX_BAD_ROW_SHARE, UpstreamShapeError } from './errors.ts';
import { ascending } from '../../shared/order.ts';

export const EPIC_SOURCE: Source = {
  name: 'EPIC, the Earth Polychromatic Imaging Camera on DSCOVR',
  url: 'https://epic.gsfc.nasa.gov/',
  credit: 'NASA EPIC Team / NOAA DSCOVR',
};

const EntrySchema = z.object({
  image: z.string().regex(/^epic_[A-Za-z0-9]{1,8}_\d{14}$/),
  /** "2026-12-10 00:03:42", UTC. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/),
  centroid_coordinates: z.object({
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180),
  }),
  dscovr_j2000_position: z.object({ x: z.number(), y: z.number(), z: z.number() }),
});

/** One photo as listed by EPIC, before we have copied the image itself. */
export interface EpicListing {
  id: string;
  takenAt: string;
  centerLat: number;
  centerLon: number;
  distanceKm: number;
  /** Path of the 1080-pixel JPEG under the EPIC site. */
  imagePath: string;
}

/** Validates EPIC's list of the latest day's photos. Oldest first. */
export function normalizeEpicList(raw: unknown): EpicListing[] {
  const list = z.array(z.unknown()).safeParse(raw);
  if (!list.success) throw new UpstreamShapeError('EPIC: the response is not a list');
  if (list.data.length === 0) {
    throw new UpstreamShapeError('EPIC: empty list, refusing to replace good data');
  }
  const listings: EpicListing[] = [];
  let bad = 0;
  for (const row of list.data) {
    const parsed = EntrySchema.safeParse(row);
    if (!parsed.success) {
      bad++;
      continue;
    }
    const e = parsed.data;
    const { x, y, z: zz } = e.dscovr_j2000_position;
    const day = e.date.slice(0, 10).replaceAll('-', '/');
    listings.push({
      id: e.image,
      takenAt: new Date(`${e.date.replace(' ', 'T')}Z`).toISOString(),
      centerLat: Math.round(e.centroid_coordinates.lat * 100) / 100,
      centerLon: Math.round(e.centroid_coordinates.lon * 100) / 100,
      distanceKm: Math.round(Math.hypot(x, y, zz)),
      imagePath: `/archive/natural/${day}/jpg/${e.image}.jpg`,
    });
  }
  if (bad / list.data.length > MAX_BAD_ROW_SHARE) {
    throw new UpstreamShapeError(`EPIC: ${bad} of ${list.data.length} entries were unreadable`);
  }
  return listings.sort((a, b) => ascending(a.takenAt, b.takenAt));
}

/** True when the bytes start like a JPEG file. Anything else is not stored. */
export function looksLikeJpeg(bytes: ArrayBuffer): boolean {
  const head = new Uint8Array(bytes, 0, Math.min(3, bytes.byteLength));
  return bytes.byteLength > 1024 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
}
