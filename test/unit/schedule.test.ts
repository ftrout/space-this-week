import { describe, expect, it } from 'vitest';
import { JOBS, jobForSlot, slotOf, SLOTS_PER_DAY } from '../../src/worker/schedule.ts';

const slots = Array.from({ length: SLOTS_PER_DAY }, (_, i) => i);

describe('schedule', () => {
  it('never gives two jobs the same slot (one source per 10 ms CPU budget)', () => {
    for (const slot of slots) {
      const owners = JOBS.filter((j) => slot % j.every === j.offset);
      expect(owners.length, `slot ${slot}`).toBeLessThanOrEqual(1);
    }
  });

  it('keeps every offset inside its cycle, and cycles dividing the day', () => {
    for (const job of JOBS) {
      expect(job.offset).toBeLessThan(job.every);
      expect(SLOTS_PER_DAY % job.every).toBe(0);
    }
  });

  it('makes a fixed, small number of upstream calls per day', () => {
    const perDay = slots.reduce((sum, slot) => {
      const job = JOBS.find((j) => j.name === jobForSlot(slot));
      return sum + (job?.upstreamCalls ?? 0);
    }, 0);
    // 8 asteroid runs x 2 calls + 1 Sentry run + 12 EONET runs
    // + 8 EPIC runs x (1 list + at most 6 photos) + 24 Kp runs x 2 calls
    // + 12 eruption runs + 12 picture-feed runs + 8 space station runs.
    // Update when a job is added.
    expect(perDay).toBe(16 + 1 + 12 + 56 + 48 + 12 + 12 + 8);
  });

  it('maps UTC time to slots', () => {
    expect(slotOf(Date.parse('2026-12-12T00:00:00Z'))).toBe(0);
    expect(slotOf(Date.parse('2026-12-12T00:09:59Z'))).toBe(0);
    expect(slotOf(Date.parse('2026-12-12T03:00:20Z'))).toBe(18);
    expect(slotOf(Date.parse('2026-12-12T23:50:00Z'))).toBe(143);
    expect(jobForSlot(0)).toBe('asteroids');
    expect(jobForSlot(18)).toBe('asteroids');
    expect(jobForSlot(143)).toBe('sentry');
    expect(jobForSlot(2)).toBe('eonet');
    expect(jobForSlot(5)).toBe('epic');
    expect(jobForSlot(1)).toBe('kp');
    expect(jobForSlot(7)).toBe('kp');
    expect(jobForSlot(8)).toBe('cme');
    expect(jobForSlot(3)).toBe('apod');
    expect(jobForSlot(16)).toBe('iss');
    expect(jobForSlot(34)).toBe('iss');
    expect(jobForSlot(4)).toBeNull();
  });
});
