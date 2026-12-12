import { describe, expect, it } from 'vitest';
import { UpstreamShapeError } from '../../src/worker/sources/cad.ts';
import { normalizeSentry } from '../../src/worker/sources/sentry.ts';
import { fixtureText } from './fixtures.ts';

describe('normalizeSentry', () => {
  const body = fixtureText('sentry/summary-trimmed.json');

  it('extracts every designation from the recorded list', () => {
    const { designations } = normalizeSentry(body);
    expect(designations).toHaveLength(47);
    expect(designations).toContain('2026 XT4');
    expect(designations).not.toContain('2010 VQ');
    // Same answer as a full JSON parse.
    const parsed = JSON.parse(body) as { data: { des: string }[] };
    expect(designations).toEqual(parsed.data.map((row) => row.des));
  });

  it.each([
    ['an error page', '<html>503 Service Unavailable</html>'],
    ['another JPL API', body.replace('Sentry Data API', 'SBDB Close Approach Data API')],
    ['a truncated body', body.slice(0, Math.floor(body.length / 2))],
    ['a count that disagrees', body.replace(/"count":\s*"?\d+"?/, '"count":9999')],
    [
      'an empty list',
      '{"signature":{"source":"NASA/JPL Sentry Data API","version":"2.0"},"count":0,"data":[]}',
    ],
    ['no count', '{"signature":{"source":"NASA/JPL Sentry Data API","version":"2.0"},"data":[]}'],
  ])('rejects %s', (_label, bad) => {
    expect(() => normalizeSentry(bad)).toThrow(UpstreamShapeError);
  });
});
