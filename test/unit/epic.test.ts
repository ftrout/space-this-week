import { describe, expect, it } from 'vitest';
import { looksLikeJpeg, normalizeEpicList } from '../../src/worker/sources/epic.ts';
import { UpstreamShapeError } from '../../src/worker/sources/errors.ts';
import { fixtureBytes, fixtureJson } from './fixtures.ts';

describe('normalizeEpicList', () => {
  const list = normalizeEpicList(fixtureJson('epic/natural.json'));

  it('reads a full day of photos, oldest first', () => {
    expect(list).toHaveLength(13);
    expect(list[0]).toEqual({
      id: 'epic_1b_20261210000831',
      takenAt: '2026-12-10T00:03:42.000Z',
      centerLat: expect.any(Number) as number,
      centerLon: expect.any(Number) as number,
      distanceKm: expect.any(Number) as number,
      imagePath: '/archive/natural/2026/12/10/jpg/epic_1b_20261210000831.jpg',
    });
    expect(list.map((l) => l.takenAt)).toEqual(list.map((l) => l.takenAt).sort());
  });

  it('works out how far away the camera was', () => {
    // DSCOVR sits near the L1 point, about 1.5 million km sunward of Earth.
    for (const l of list) {
      expect(l.distanceKm).toBeGreaterThan(1_300_000);
      expect(l.distanceKm).toBeLessThan(1_700_000);
    }
  });

  it('reads a partly published day too', () => {
    const partial = normalizeEpicList(fixtureJson('epic/natural-partial-day.json'));
    expect(partial).toHaveLength(5);
    expect(partial[0]!.takenAt).toBe('2026-12-09T00:13:03.000Z');
  });

  it.each<[string, unknown]>([
    ['an error page', '<html>Service Unavailable</html>'],
    ['an object instead of a list', { error: 'no data' }],
    ['an empty list', []],
  ])('rejects %s', (_label, body) => {
    expect(() => normalizeEpicList(body)).toThrow(UpstreamShapeError);
  });

  it('tolerates one unreadable entry in a day, rejects a day that is mostly unreadable', () => {
    const day = fixtureJson<Record<string, unknown>[]>('epic/natural.json');
    day[0] = { ...day[0], image: '../../etc/passwd' };
    expect(normalizeEpicList(day)).toHaveLength(12);
    for (const entry of day.slice(0, 5)) entry['date'] = 'yesterday';
    expect(() => normalizeEpicList(day)).toThrow(/5 of 13 entries were unreadable/);
  });
});

describe('looksLikeJpeg', () => {
  it('accepts a real photo and nothing else', () => {
    const photo = fixtureBytes('epic/sample-thumb.jpg');
    expect(looksLikeJpeg(photo.buffer as ArrayBuffer)).toBe(true);
    expect(
      looksLikeJpeg(
        new TextEncoder().encode('<html>Not found</html>'.repeat(100)).buffer as ArrayBuffer,
      ),
    ).toBe(false);
    expect(looksLikeJpeg(photo.slice(0, 200).buffer as ArrayBuffer)).toBe(false);
    expect(looksLikeJpeg(new ArrayBuffer(0))).toBe(false);
  });
});
