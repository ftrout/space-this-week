// The words around the pictures: the since-1995 comparison, credits, the
// "nothing new" check and the guided tour. Recorded feed only.
import { describe, expect, it } from 'vitest';
import { buildApodTour, type ApodTourFormat } from '../../src/shared/apod-tour.ts';
import {
  APOD_LATE_AFTER_HOURS,
  apodIsLate,
  creditText,
  daysApart,
  galleryWeek,
  kindWord,
  linkCount,
  richToText,
  shortCredit,
  wordCount,
} from '../../src/shared/apod.ts';
import { apodSeries, REFERENCE } from '../../src/shared/compare.ts';
import { GLOSSARY } from '../../src/shared/glossary.ts';
import type { ApodData } from '../../src/shared/types.ts';
import { fixtureApod } from './fixtures.ts';

const ALARMIST = /danger|threat|doom|killer|terrif|catastroph|devastat|warning|!/i;
const data = fixtureApod();
const fmt: ApodTourFormat = {
  day: (date) => `day(${date})`,
  weekday: (date) => `weekday(${date})`,
  longDate: (date) => `long(${date})`,
  count: (n) => n.toLocaleString('en-US'),
};
const from = (start: number, n: number): ApodData => ({
  entries: data.entries.slice(start, start + n),
});

describe('apodSeries', () => {
  it('counts days from the first picture, with its source', () => {
    expect(REFERENCE.apodFirstDay.value).toBe('1995-06-16');
    expect(REFERENCE.apodFirstDay.source).toMatch(/^https:\/\/science\.nasa\.gov\//);
    expect(apodSeries('1995-06-16')).toMatchObject({ dayNumber: 1, years: 0 });
    expect(apodSeries('1995-06-25').dayNumber).toBe(10);
    expect(apodSeries('1996-06-15').years).toBe(0);
    expect(apodSeries('1996-06-16')).toMatchObject({ dayNumber: 367, years: 1 }); // 1996 is a leap year
    expect(apodSeries('2026-12-12')).toEqual({
      dayNumber: 11503,
      years: 31,
      viewing: '8 days',
      text: 'One a day for 31 years. At one picture a minute, looking through them all would take about 8 days',
    });
  });

  it('reads sensibly in the first days and the first year', () => {
    expect(apodSeries('1995-06-16').text).toBe(
      'One a day for 1 day. At one picture a minute, looking through them all would take about 60 seconds',
    );
    expect(apodSeries('1995-09-01').text).toMatch(/^One a day for 78 days\. .* about 78 minutes$/);
  });
});

describe('credits and counts', () => {
  it('drops a leading "Credit:" and tidies the spaces the links left', () => {
    const credits = data.entries.map(creditText);
    expect(credits[0]).toBe('Mikiya Sato (Nippon Meteor Society)');
    expect(credits[5]).toBe('Kay Ogetay');
    for (const credit of credits) {
      expect(credit).not.toMatch(/^(image )?credit/i);
      expect(credit).not.toMatch(/\( | [,;)]|\s{2}/);
      expect(credit.length).toBeGreaterThan(3);
    }
    // The feed writes the label on some days only.
    expect(richToText(data.entries[17]!.credit)).toMatch(/^Credit: NASA\/JPL-Caltech SPHEREx/);
    expect(credits[17]).toMatch(/^NASA\/JPL-Caltech SPHEREx/);
  });

  it('shortens a long credit for a caption without cutting a word', () => {
    expect(shortCredit(data.entries[0]!)).toBe('Mikiya Sato (Nippon Meteor Society)');
    expect(shortCredit(data.entries[3]!)).toBe('ESA/Gaia/DPAC and others');
    for (const e of data.entries) {
      const short = shortCredit(e);
      expect(short.length, e.date).toBeLessThanOrEqual(60 + ' and others'.length);
      expect(creditText(e).startsWith(short.replace(/ and others$/, '')), e.date).toBe(true);
      expect(short, e.date).not.toMatch(/[,;(]\s*( and others)?$/);
    }
  });

  it('counts words, links and days', () => {
    expect(wordCount([{ text: 'One two ' }, { text: 'three', href: 'https://a.test/' }])).toBe(3);
    expect(wordCount(data.entries[0]!.explanation)).toBeGreaterThan(150);
    expect(linkCount(data.entries[0]!.explanation)).toBe(9);
    expect(daysApart('2026-12-09', '2026-12-12')).toBe(3);
    expect(daysApart('2026-11-30', '2026-12-01')).toBe(1);
    expect(kindWord(data.entries[0]!)).toBe('picture');
    expect(kindWord(data.entries[3]!)).toBe('video');
  });
});

describe('apodIsLate', () => {
  const posted = Date.parse(data.entries[0]!.publishedAt);
  it('stays quiet for a day and a half, then says so', () => {
    expect(apodIsLate(data, posted + 20 * 3_600_000)).toBe(false);
    expect(apodIsLate(data, posted + APOD_LATE_AFTER_HOURS * 3_600_000)).toBe(false);
    expect(apodIsLate(data, posted + (APOD_LATE_AFTER_HOURS + 1) * 3_600_000)).toBe(true);
    expect(apodIsLate({ entries: [] }, posted)).toBe(false);
  });
});

describe('guided tour', () => {
  const stops = buildApodTour(data, fmt);

  it('makes seven stops for the recorded week, starting wide and ending with a handoff', () => {
    expect(stops.map((s) => s.id)).toEqual([
      'overview',
      'latest',
      'video',
      'earlier',
      'oldest',
      'archive',
      'handoff',
    ]);
    expect(stops.map((s) => s.focusId)).toEqual([
      null,
      '2026-12-12',
      '2026-12-09',
      '2026-12-10',
      '2026-12-06',
      null,
      null,
    ]);
    expect(new Set(stops.filter((s) => s.focusId).map((s) => s.focusId)).size).toBe(4);
  });

  it('pairs each stop with a fact from the feed', () => {
    const [overview, latest, video, earlier, oldest, archive, handoff] = stops;
    expect(overview!.label).toBe('The last 7 days');
    expect(overview!.caption).toBe(
      'NASA has shown a different picture of the universe every day since long(1995-06-16): about 11,503 so far. At one a minute, seeing them all would take about 8 days. Here are the newest 7.',
    );
    expect(latest!.label).toBe('Latest \u00b7 weekday(2026-12-12), day(2026-12-12)');
    expect(latest!.caption).toBe(
      "\u201cPhaethon's Brood\u201d. NASA\u2019s astronomers begin: \u201cBased on its well-measured orbit, 3200 Phaethon (sounds like FAY-eh-thon) is recognized as the source of the meteoroid stream responsible for the annual Geminid Meteor Shower.\u201d Picture: Mikiya Sato (Nippon Meteor Society).",
    );
    expect(video!.label).toBe('A video day \u00b7 day(2026-12-09)');
    expect(video!.caption).toContain('it plays only when you press play');
    expect(video!.caption).toContain('Video: ESA/Gaia/DPAC and others.');
    expect(earlier!.label).toBe('2 days earlier \u00b7 day(2026-12-10)');
    expect(oldest!.label).toBe('The back of the gallery \u00b7 day(2026-12-06)');
    expect(oldest!.caption).toMatch(
      /^The oldest video hanging here: \u201cParker: Sounds of the Solar Wind\u201d\./,
    );
    expect(archive!.caption).toContain('goes back 30 days, to day(2026-11-13)');
    expect(handoff!.caption).toContain('tap it again to see it larger');
  });

  it('always has 4 to 7 stops, whatever the feed holds', () => {
    for (let start = 0; start < 24; start++) {
      for (const n of [1, 2, 3, 4, 7, 30]) {
        const some = from(start, n);
        const tour = buildApodTour(some, fmt);
        const label = `${some.entries.length} entries from ${start}`;
        if (some.entries.length === 1) {
          expect(
            tour.map((s) => s.id),
            label,
          ).toEqual(['overview', 'latest', 'words', 'handoff']);
          expect(tour[2]!.caption, label).toMatch(/runs to \d+ words, with \d+ links? to follow/);
          continue;
        }
        expect(tour.length, label).toBeGreaterThanOrEqual(4);
        expect(tour.length, label).toBeLessThanOrEqual(7);
        expect(tour[0]!.id).toBe('overview');
        expect(tour.at(-1)!.id).toBe('handoff');
        const week = new Set(galleryWeek(some).map((e) => e.date));
        for (const stop of tour) {
          if (stop.focusId !== null) expect(week.has(stop.focusId), label).toBe(true);
          expect(stop.timeMs).toBeNull();
          expect(stop.caption.length, `${label} ${stop.id}`).toBeLessThan(420);
        }
        const focused = tour.filter((s) => s.focusId).map((s) => s.focusId);
        expect(new Set(focused).size, label).toBe(focused.length);
      }
    }
    expect(buildApodTour({ entries: [] }, fmt)).toEqual([]);
  });

  it('keeps our own words calm (NASA\u2019s quoted sentences are theirs)', () => {
    for (const stop of stops) {
      const ours = stop.caption.replace(/\u201c[^\u201d]*\u201d/g, '');
      expect(ours, stop.id).not.toMatch(ALARMIST);
      expect(stop.label, stop.id).not.toMatch(ALARMIST);
    }
  });
});

describe('glossary for this page', () => {
  it('has the three entries the page shows', () => {
    expect(GLOSSARY.apod.body).toContain('June 16, 1995');
    expect(GLOSSARY.apodRights.body).toContain('ask the owner');
    expect(GLOSSARY.galleryReal.body).toContain('not a map of the sky');
  });
});
