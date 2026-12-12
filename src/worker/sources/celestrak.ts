// CelesTrak's orbit for the International Space Station, as JSON (the OMM
// field names). Fields are documented in test/fixtures/FIELDS.md.
//
// The numbers describe an orbit, not a position: the browser works out where
// the station is with the SGP4 model. So this file's whole job is to make
// sure that what reaches KV really is a current orbit of the station.
import { ISS_CATALOG_NUMBER } from '../../shared/iss.ts';
import { IssDataSchema, IssElementsSchema, type IssData, type Source } from '../../shared/types.ts';
import { UpstreamShapeError } from './errors.ts';

export const CELESTRAK_SOURCE: Source = {
  name: 'CelesTrak orbit data (from the US Space Force satellite catalogue)',
  url: 'https://celestrak.org/NORAD/elements/',
  credit: 'CelesTrak, Dr. T.S. Kelso',
};

/** Elements dated further ahead than this are a mistake, not a forecast. */
const MAX_AHEAD_MS = 24 * 3_600_000;
/** Elements older than this say little about where the station is now. */
const MAX_AGE_MS = 30 * 24 * 3_600_000;

/**
 * Check and tidy one response.
 * @param raw  The parsed JSON: an array holding one object.
 * @param now  When it was fetched, to reject elements from the wrong era.
 */
export function normalizeIssElements(raw: unknown, now: Date): IssData {
  if (!Array.isArray(raw)) throw new UpstreamShapeError('CelesTrak: expected a JSON array');
  const mine = raw.filter(
    (row) =>
      typeof row === 'object' &&
      row !== null &&
      Number((row as { NORAD_CAT_ID?: unknown }).NORAD_CAT_ID) === ISS_CATALOG_NUMBER,
  );
  if (mine.length !== 1) {
    throw new UpstreamShapeError(
      `CelesTrak: expected one object for ${ISS_CATALOG_NUMBER}, got ${mine.length}`,
    );
  }
  const parsed = IssElementsSchema.safeParse(mine[0]);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new UpstreamShapeError(
      `CelesTrak: ${issue?.path.join('.') ?? 'elements'}: ${issue?.message ?? 'not valid'}`,
    );
  }
  const elements = parsed.data;
  // OMM writes UTC without a zone: "2026-12-12T10:05:20.064768".
  const epochMs = Date.parse(`${elements.EPOCH}Z`);
  if (!Number.isFinite(epochMs)) throw new UpstreamShapeError('CelesTrak: unreadable EPOCH');
  const age = now.getTime() - epochMs;
  if (age < -MAX_AHEAD_MS) throw new UpstreamShapeError('CelesTrak: EPOCH is in the future');
  if (age > MAX_AGE_MS) throw new UpstreamShapeError('CelesTrak: EPOCH is more than 30 days old');
  return IssDataSchema.parse({
    catalogName: elements.OBJECT_NAME.trim(),
    epoch: new Date(epochMs).toISOString(),
    elements,
  });
}
