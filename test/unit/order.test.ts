import { describe, expect, it } from 'vitest';
import { ascending, descending } from '../../src/shared/order.ts';

describe('sorting timestamps and ids', () => {
  const times = [
    '2026-12-13T06:00:59.085Z',
    '2026-12-09T23:59:59.999Z',
    '2026-12-13T05:20:58.953Z',
    '2026-12-10T00:00:00.000Z',
  ];

  it('puts ISO timestamps in the same order as the times they name', () => {
    const byTime = [...times].sort((a, b) => Date.parse(a) - Date.parse(b));
    expect([...times].sort(ascending)).toEqual(byTime);
    expect([...times].sort(descending)).toEqual([...byTime].reverse());
  });

  it('treats equal strings as equal, so a tie-breaker can decide', () => {
    expect(ascending('2026-12-12', '2026-12-12')).toBe(0);
    expect(ascending('a', 'b')).toBeLessThan(0);
    expect(descending('a', 'b')).toBeGreaterThan(0);
  });
});
