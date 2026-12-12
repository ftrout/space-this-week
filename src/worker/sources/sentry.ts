// JPL Sentry impact-monitoring list -> the set of designations on it.
// Fields we depend on are documented in test/fixtures/FIELDS.md.
import { SentryDataSchema, type SentryData, type Source } from '../../shared/types.ts';
import { UpstreamShapeError } from './cad.ts';

export const SENTRY_SOURCE: Source = {
  name: 'JPL Sentry: Earth Impact Monitoring',
  url: 'https://cneos.jpl.nasa.gov/sentry/',
  credit: 'NASA/JPL-Caltech',
};

/**
 * The live list is about 600 KB. Parsing that as JSON would use most of the
 * free plan's 10 ms CPU budget, so we scan the text for the one field we
 * need and cross-check the number found against the declared `count`.
 */
export function normalizeSentry(body: string): SentryData {
  if (!body.includes('"source":"NASA/JPL Sentry Data API"')) {
    throw new UpstreamShapeError('sentry: signature missing, not the Sentry API');
  }
  const count = /"count"\s*:\s*"?(\d+)"?/.exec(body)?.[1];
  if (count === undefined) throw new UpstreamShapeError('sentry: no count');

  const designations = Array.from(body.matchAll(/"des"\s*:\s*"([^"]+)"/g), (m) => m[1] as string);
  if (designations.length !== Number(count)) {
    throw new UpstreamShapeError(
      `sentry: count is ${count} but found ${designations.length} designations`,
    );
  }
  const parsed = SentryDataSchema.safeParse({ designations });
  if (!parsed.success) throw new UpstreamShapeError('sentry: empty list');
  return parsed.data;
}
