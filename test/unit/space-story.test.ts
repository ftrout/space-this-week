// The space weather page's reasoning and words: magnetic latitude, the aurora
// rule of thumb, tonight's dark hours, where an eruption is at a moment, the
// places a visitor can stand, and the guided tour. All from recorded data.
import { describe, expect, it } from 'vitest';
import {
  AURORA_ANSWER,
  AURORA_CAVEAT,
  auroraEdgeCity,
  auroraEdgeDeg,
  auroraLevelAt,
  auroraOutlook,
  auroraReason,
  HORIZON_REACH_KM,
  isDark,
  kpNeeded,
  magneticLatitudeDeg,
  magneticLatitudeLine,
  nextNight,
  type AuroraFormat,
} from '../../src/shared/aurora.ts';
import {
  angleFromEarthDeg,
  canDraw,
  directionVector,
  directionWords,
  eruptionDistanceAu,
  eruptionTimeAtAu,
  FOLLOWED_TO_AU,
  MEASURED_AT_AU,
} from '../../src/shared/cme-motion.ts';
import {
  CME_SPEED_CLASSES,
  cmeSpeedClass,
  cmeWidthAtEarth,
  geomagneticStorm,
  ORBITS,
  sunToEarthTime,
} from '../../src/shared/compare.ts';
import { AU_KM, SUN_RADIUS_KM } from '../../src/shared/constants.ts';
import { allPlaces, customPlace, placeForTimeZone } from '../../src/shared/places.ts';
import { buildSpaceTour, type SpaceTourFormat } from '../../src/shared/space-tour.ts';
import {
  findSpaceSuperlatives,
  formatKp,
  kpWords,
  latestMeasured,
  peakMeasured,
  readingAt,
  spaceSuperlativesOf,
  spaceWeatherHeadline,
  upcomingArrivals,
} from '../../src/shared/space-weather.ts';
import type { CmeData, Eruption, KpData, KpReading } from '../../src/shared/types.ts';
import { fixtureEruptions, fixtureKp } from './fixtures.ts';

/** Twenty minutes after the fixtures were recorded: Saturday afternoon in New York. */
const NOW = Date.parse('2026-12-12T20:00:00Z');
const HOUR = 3_600_000;
const ALARMIST = /danger|threat|doom|killer|terrif|catastroph|devastat|warning|!/i;

const kp = fixtureKp();
const cme = fixtureEruptions();
const place = (zone: string) => {
  const p = placeForTimeZone(zone);
  if (!p) throw new Error(`no place for ${zone}`);
  return p;
};
const newYork = place('America/New_York');
const fmt: SpaceTourFormat & AuroraFormat = {
  speed: (kms) => `${kms} km/s`,
  day: (iso) => `day ${iso.slice(0, 10)}`,
  weekday: (iso) => `weekday ${iso.slice(0, 10)}`,
  distance: (km) => `about ${Math.round(km)} km`,
  window: (ms) => `${new Date(ms).toISOString().slice(11, 16)}`,
};

describe('magnetic latitude', () => {
  // Corrected geomagnetic latitudes published by the Finnish Meteorological
  // Institute for its IMAGE magnetometer stations (epoch 2001). The field
  // drifts, so ours (epoch 2027) may differ by up to a degree.
  // https://space.fmi.fi/image/www/index.php?page=stations
  const stations: [name: string, lat: number, lon: number, cgm: number][] = [
    ['Tromsø', 69.66, 18.94, 66.64],
    ['Kiruna', 67.84, 20.42, 64.69],
    ['Sodankylä', 67.37, 26.63, 63.92],
    ['Nurmijärvi', 60.5, 24.65, 56.89],
    ['Uppsala', 59.9, 17.35, 56.51],
    ['Tartu', 58.26, 26.46, 54.47],
    ['Hel', 54.61, 18.82, 50.7],
    ['Wingst', 53.74, 9.07, 50.01],
    ['Niemegk', 52.07, 12.68, 47.96],
  ];
  it.each(stations)('agrees with the published value for %s', (_name, lat, lon, cgm) => {
    expect(Math.abs(magneticLatitudeDeg({ lat, lon }) - cgm)).toBeLessThan(1.2);
  });

  it('is negative south of the magnetic equator', () => {
    expect(magneticLatitudeDeg(place('Australia/Hobart'))).toBeLessThan(-50);
  });

  it('backs the example in the glossary: Toronto is magnetically north of Paris', () => {
    expect(Math.round(magneticLatitudeDeg({ lat: 43.65, lon: -79.38 }))).toBe(52);
    expect(Math.round(magneticLatitudeDeg({ lat: 48.86, lon: 2.35 }))).toBe(44);
  });

  it('wraps across the date line without a jump', () => {
    const west = magneticLatitudeDeg({ lat: 60, lon: -179.99 });
    const east = magneticLatitudeDeg({ lat: 60, lon: 179.99 });
    expect(Math.abs(west - east)).toBeLessThan(0.05);
  });
});

describe('the aurora rule of thumb', () => {
  it('puts the edge at 66 degrees for Kp 0 and 2 degrees lower per step', () => {
    expect(auroraEdgeDeg(0)).toBe(66);
    expect(auroraEdgeDeg(5)).toBe(56);
    expect(auroraEdgeDeg(9)).toBe(48);
  });

  it('says good when the zone reaches a place, possible within 500 km, else unlikely', () => {
    expect(HORIZON_REACH_KM).toBe(500);
    expect(auroraLevelAt(60, 3)).toBe('good');
    expect(auroraLevelAt(-60, 3)).toBe('good');
    expect(auroraLevelAt(56, 3)).toBe('possible'); // 4 degrees is about 445 km
    expect(auroraLevelAt(55, 3)).toBe('unlikely'); // 5 degrees is about 556 km
  });

  it('works out the Kp a place needs', () => {
    expect(kpNeeded(66, 'good')).toBe(0);
    expect(kpNeeded(60, 'good')).toBe(3);
    expect(kpNeeded(48.5, 'good')).toBe(9);
    expect(kpNeeded(48.5, 'possible')).toBe(7);
    // Out of reach of the scale.
    expect(kpNeeded(20, 'possible')).toBeGreaterThan(9);
  });

  it('names a city level with the edge', () => {
    expect(auroraEdgeCity(0)).toBe('about level with Dawson City');
    expect(auroraEdgeCity(3)).toBe('about level with Edmonton');
    expect(auroraEdgeCity(5)).toBe('between Oslo and Vancouver');
    expect(auroraEdgeCity(9)).toBe('about level with London');
  });

  it('draws the zone along the real magnetic field in both hemispheres', () => {
    for (const south of [false, true]) {
      const line = magneticLatitudeLine(60, south);
      expect(line).toHaveLength(120);
      for (const point of line) {
        expect(Math.sign(point.lat)).toBe(south ? -1 : 1);
        expect(Math.abs(Math.abs(magneticLatitudeDeg(point)) - 60)).toBeLessThan(0.3);
      }
    }
    // Over North America the zone dips far further south than over Siberia.
    const north = magneticLatitudeLine(60, false, 30);
    const at = (lon: number): number => north.find((p) => p.lon === lon)!.lat;
    expect(at(-90)).toBeLessThan(52);
    expect(at(120)).toBeGreaterThan(62);
  });
});

describe('tonight', () => {
  it('finds the dark hours that come next', () => {
    // In 10-minute steps, from where the Sun is (see sky.test.ts).
    const night = nextNight(newYork, NOW)!;
    expect(new Date(night.startMs).toISOString()).toBe('2026-12-12T22:40:00.000Z');
    expect(new Date(night.endMs).toISOString()).toBe('2026-12-13T11:10:00.000Z');
    expect(isDark(newYork, NOW)).toBe(false);
    expect(isDark(newYork, night.startMs + HOUR)).toBe(true);
  });

  it('starts now when it is already dark', () => {
    const reykjavik = place('Atlantic/Reykjavik');
    expect(nextNight(reykjavik, NOW)!.startMs).toBe(NOW);
  });

  it('finds no night in the Antarctic summer', () => {
    expect(nextNight(place('Antarctica/McMurdo'), NOW)).toBeNull();
  });

  it('gives New York little chance on a calm night and says what it would take', () => {
    const o = auroraOutlook(newYork, kp.readings, NOW);
    expect(o).toMatchObject({ level: 'unlikely', look: 'north', kpForPossible: 7, kpForGood: 9 });
    expect(o.peak).toMatchObject({ at: '2026-12-13T09:00:00.000Z', kind: 'predicted' });
    expect(o.magLatDeg).toBeCloseTo(48.5, 1);
    expect(auroraReason(o, 'New York', fmt)).toBe(
      'The highest Kp expected in tonight\u2019s dark hours is 2.7, from 09:00. From New York you would need about Kp 7 or more.',
    );
  });

  it('gives places under the zone a good chance', () => {
    const o = auroraOutlook(place('America/Anchorage'), kp.readings, NOW);
    expect(o.level).toBe('good');
    expect(o.edgeGapKm).toBe(0);
    expect(auroraReason(o, 'Anchorage', fmt)).toContain(
      'the aurora zone reaches as far as Anchorage',
    );
  });

  it('says possible, with a distance and a direction, when the zone is near', () => {
    // A storm-level forecast for tonight puts the edge within reach of Oslo.
    const stormy: KpReading[] = kp.readings.map((r) =>
      r.kind === 'predicted' ? { ...r, kp: 3 } : r,
    );
    const o = auroraOutlook(place('Europe/Oslo'), stormy, NOW);
    expect(o.level).toBe('possible');
    expect(auroraReason(o, 'Oslo', fmt)).toMatch(
      /^The highest Kp expected in tonight\u2019s dark hours is 3, from \d\d:00\. That puts the edge of the aurora zone about \d+ km to the north of Oslo: near enough to show low on the northern horizon/,
    );
  });

  it('is honest about places the scale cannot reach, with no dark, or with no forecast', () => {
    const singapore = auroraOutlook(place('Asia/Singapore'), kp.readings, NOW);
    expect(singapore.level).toBe('unlikely');
    expect(auroraReason(singapore, 'Singapore', fmt)).toContain(
      'a long way from the magnetic poles',
    );

    const mcmurdo = auroraOutlook(place('Antarctica/McMurdo'), kp.readings, NOW);
    expect(mcmurdo.level).toBe('no-dark');
    expect(auroraReason(mcmurdo, 'McMurdo', fmt)).toContain('does not get dark enough');

    const none = auroraOutlook(newYork, [], NOW);
    expect(none.level).toBe('no-forecast');
    expect(auroraReason(none, 'New York', fmt)).toContain('does not reach tonight');
  });

  it('never promises: every answer is hedged and the caveat names what is left out', () => {
    expect(Object.values(AURORA_ANSWER)).toEqual([
      'Good chance',
      'Possible, low on the horizon',
      'Unlikely',
      'Not dark enough',
      'No forecast yet',
    ]);
    expect(AURORA_CAVEAT).toMatch(/clouds, moonlight or city lights/);
  });
});

describe('places', () => {
  it('guesses a city from the device time zone, including old zone names', () => {
    expect(newYork).toMatchObject({ name: 'New York', country: 'US' });
    expect(newYork.lat).toBeCloseTo(40.71, 1);
    expect(placeForTimeZone('Asia/Calcutta')?.name).toBe('Kolkata');
    expect(placeForTimeZone('Atlantic/Reykjavik')?.name).toBe('Reykjav\u00edk');
    expect(placeForTimeZone('UTC')).toBeNull();
    expect(placeForTimeZone(undefined)).toBeNull();
  });

  it('lists every place once, sorted by name, with sane coordinates', () => {
    const places = allPlaces();
    expect(places.length).toBeGreaterThan(400);
    expect(new Set(places.map((p) => p.zone)).size).toBe(places.length);
    for (const p of places) {
      expect(Math.abs(p.lat), p.name).toBeLessThanOrEqual(90);
      expect(Math.abs(p.lon), p.name).toBeLessThanOrEqual(180);
      expect(p.name, p.zone ?? '').not.toMatch(/[_/]/);
    }
    const names = places.map((p) => p.name);
    expect([...names].sort((a, b) => a.localeCompare(b, 'en'))).toEqual(names);
  });

  it('rounds a chosen spot to a tenth of a degree, so it is not an address', () => {
    expect(customPlace(40.71234, -74.0061, 'Near New York')).toEqual({
      zone: null,
      country: null,
      name: 'Near New York',
      lat: 40.7,
      lon: -74,
    });
  });
});

describe('where an eruption is', () => {
  const byId = (id: string): Eruption => cme.eruptions.find((e) => e.id === id)!;
  const fastest = byId('2026-12-05T14:36:00-CME-001');
  const due = byId('2026-12-10T05:53:00-CME-001');

  it('can draw the ones with a measured direction', () => {
    expect(cme.eruptions.filter(canDraw)).toHaveLength(10);
    expect(canDraw({ ...fastest, lonDeg: null })).toBe(false);
    expect(canDraw({ ...fastest, speedKms: null, earthArrivalAt: null })).toBe(false);
  });

  it('starts at the Sun, crosses the measuring line when NASA says, then keeps its speed', () => {
    const start = Date.parse(fastest.startAt);
    expect(eruptionDistanceAu(fastest, start - 1)).toBeNull();
    expect(eruptionDistanceAu(fastest, start)).toBeCloseTo(SUN_RADIUS_KM / AU_KM, 6);
    expect(MEASURED_AT_AU).toBeCloseTo(0.1, 3);
    expect(eruptionDistanceAu(fastest, Date.parse(fastest.measuredAt!))).toBeCloseTo(0.1, 3);
    // 936 km/s for a day is 0.54 of the way to Earth's distance.
    const dayLater = eruptionDistanceAu(fastest, Date.parse(fastest.measuredAt!) + 24 * HOUR)!;
    expect(dayLater - MEASURED_AT_AU).toBeCloseTo((936 * 86_400) / AU_KM, 3);
    // And is dropped once it is past the part of space the view shows.
    expect(eruptionDistanceAu(fastest, start + 96 * HOUR)).toBeNull();
    expect(FOLLOWED_TO_AU).toBeGreaterThan(1.52);
  });

  it('reaches Earth\u2019s distance at the time NASA\u2019s model gives', () => {
    expect(due.earth).toBe('minor');
    expect(eruptionDistanceAu(due, Date.parse(due.earthArrivalAt!))).toBeCloseTo(1, 6);
    expect(new Date(eruptionTimeAtAu(due, 1)!).toISOString()).toBe(due.earthArrivalAt);
  });

  it('finds the moment an eruption is a given distance out', () => {
    const at = eruptionTimeAtAu(fastest, 0.55)!;
    expect(eruptionDistanceAu(fastest, at)).toBeCloseTo(0.55, 3);
    expect(eruptionTimeAtAu(fastest, 5)).toBeNull();
    expect(eruptionTimeAtAu({ ...fastest, speedKms: null, measuredAt: null }, 0.5)).toBeNull();
  });

  it('estimates the crossing time from the speed when NASA gives none', () => {
    const e = { ...fastest, measuredAt: null };
    const crossing = eruptionTimeAtAu(e, MEASURED_AT_AU)!;
    const expected = ((MEASURED_AT_AU * AU_KM - SUN_RADIUS_KM) / 936) * 1000;
    expect(Math.abs(crossing - Date.parse(e.startAt) - expected)).toBeLessThan(60_000);
  });

  it('turns NASA\u2019s direction into the scene\u2019s axes: Earth on +X, north up, west on -Z', () => {
    const close = (v: number[], w: number[]) =>
      v.forEach((x, i) => expect(x).toBeCloseTo(w[i]!, 9));
    close(directionVector(0, 0), [1, 0, 0]);
    close(directionVector(0, 90), [0, 0, -1]);
    close(directionVector(90, 0), [0, 1, 0]);
    expect(angleFromEarthDeg(0, 90)).toBeCloseTo(90, 9);
    expect(angleFromEarthDeg(30, 0)).toBeCloseTo(30, 9);
  });

  it('says the direction in words', () => {
    expect(directionWords(12, 23)).toBe(
      '23\u00b0 west and 12\u00b0 north of the Sun\u2013Earth line',
    );
    expect(directionWords(-5.4, -120)).toBe(
      '120\u00b0 east and 5\u00b0 south of the Sun\u2013Earth line, from the far side of the Sun',
    );
    expect(directionWords(0.2, 0.3)).toBe('straight along the Sun\u2013Earth line');
  });
});

describe('space weather comparisons', () => {
  it('files Kp under NOAA\u2019s storm levels', () => {
    expect(geomagneticStorm(4.33).level).toBe(0);
    expect(geomagneticStorm(4.67)).toEqual({ level: 1, code: 'G1', name: 'minor' });
    expect(geomagneticStorm(6)).toEqual({ level: 2, code: 'G2', name: 'moderate' });
    // "Kp = 8, including a 9-" is G4; only Kp 9 itself is G5.
    expect(geomagneticStorm(8.67).code).toBe('G4');
    expect(geomagneticStorm(9).code).toBe('G5');
  });

  it('sorts eruptions into NASA\u2019s speed classes', () => {
    expect(cmeSpeedClass(499).letter).toBe('S');
    expect(cmeSpeedClass(500).letter).toBe('C');
    expect(cmeSpeedClass(1999).letter).toBe('O');
    expect(cmeSpeedClass(2000).letter).toBe('R');
    expect(cmeSpeedClass(3000).letter).toBe('ER');
    expect(CME_SPEED_CLASSES.source).toMatch(/^https:\/\/ccmc\.gsfc\.nasa\.gov\//);
  });

  it('turns a speed into a trip from the Sun to Earth', () => {
    expect(sunToEarthTime(936).text).toBe('about 2 days');
    expect(sunToEarthTime(450).text).toBe('about 4 days');
    expect(sunToEarthTime(2500).text).toBe('about 17 hours');
    expect(sunToEarthTime(936).hours).toBeCloseTo(AU_KM / 936 / 3600, 6);
  });

  it('turns an angle into a width at Earth\u2019s distance', () => {
    // A 45-degree half-angle is twice Earth's distance from the Sun across.
    const wide = cmeWidthAtEarth(45);
    expect(wide.km).toBeCloseTo(2 * AU_KM, 0);
    expect(wide.text).toMatch(/^about [\d,]+ Earths side by side$/);
    // A full halo is capped: past 80 degrees a cone stops being a useful picture.
    expect(cmeWidthAtEarth(90).km).toBe(cmeWidthAtEarth(80).km);
  });

  it('keeps the orbits in order, in units of Earth\u2019s distance', () => {
    expect(ORBITS.rings.map((r) => r.name)).toEqual(['Mercury', 'Venus', 'Earth', 'Mars']);
    expect(ORBITS.rings.map((r) => Number(r.au.toFixed(2)))).toEqual([0.39, 0.72, 1, 1.52]);
    expect(ORBITS.source).toMatch(/^https:\/\/nssdc\.gsfc\.nasa\.gov\//);
  });
});

describe('space weather words', () => {
  it('reads Kp the way NOAA publishes it', () => {
    expect(formatKp(4)).toBe('4');
    expect(formatKp(2.67)).toBe('2.7');
    expect(kpWords(1)).toBe('calm');
    expect(kpWords(3.33)).toBe('unsettled');
    expect(kpWords(5)).toBe('a minor storm');
    expect(kpWords(9)).toBe('an extreme storm');
  });

  it('finds the latest and the highest measured value, and the value at a moment', () => {
    expect(latestMeasured(kp.readings)).toMatchObject({ at: '2026-12-12T15:00:00.000Z', kp: 1 });
    expect(peakMeasured(kp.readings)?.kind).toBe('observed');
    expect(readingAt(kp.readings, Date.parse('2026-12-12T16:59:00Z'))?.at).toBe(
      '2026-12-12T15:00:00.000Z',
    );
    expect(readingAt(kp.readings, Date.parse(kp.readings[0]!.at) - 1)).toBeNull();
    expect(readingAt(kp.readings, Date.parse(kp.readings.at(-1)!.at) + 4 * HOUR)).toBeNull();
  });

  it('labels the week\u2019s record holders, and only when there is something to compare', () => {
    const records = findSpaceSuperlatives(cme.eruptions);
    expect(records.fastest?.speedKms).toBe(936);
    expect(records.widest?.halfAngleDeg).toBe(37);
    expect(spaceSuperlativesOf(records.fastest!, records)).toEqual(['Fastest this week']);
    expect(findSpaceSuperlatives(cme.eruptions.slice(0, 1))).toEqual({
      fastest: null,
      widest: null,
    });
  });

  it('writes the headline in the visitor\u2019s own days', () => {
    expect(spaceWeatherHeadline(kp, cme, NOW, () => 'Sunday')).toBe(
      'The Sun launched 15 eruptions in 7 days. NASA\u2019s model has 2 brushing past Earth, the first around Sunday. Earth\u2019s magnetic field is calm: Kp 1 out of 9.',
    );
    expect(upcomingArrivals(cme.eruptions, NOW)).toHaveLength(2);
  });

  it('covers the other weeks: nothing coming, a direct arrival, a quiet Sun, a storm', () => {
    const later = Date.parse('2026-12-20T00:00:00Z');
    expect(spaceWeatherHeadline(null, cme, later)).toBe(
      'The Sun launched 15 eruptions in 7 days. None is expected to reach Earth in the coming days.',
    );
    const direct: CmeData = {
      ...cme,
      eruptions: cme.eruptions
        .filter((e) => e.id === '2026-12-10T05:53:00-CME-001')
        .map((e) => ({ ...e, earth: 'direct' as const })),
    };
    expect(spaceWeatherHeadline(null, direct, NOW, () => 'Sunday')).toBe(
      'The Sun launched 1 eruption in 7 days. NASA\u2019s model has one reaching Earth around Sunday.',
    );
    expect(spaceWeatherHeadline(null, { ...cme, eruptions: [] }, NOW)).toBe(
      'No eruptions have left the Sun in the past 7 days.',
    );
    const stormy: KpData = {
      ...kp,
      readings: [{ at: '2026-12-12T15:00:00.000Z', kp: 6, kind: 'observed', storm: 2 }],
    };
    expect(spaceWeatherHeadline(stormy, null, NOW)).toBe(
      'A moderate storm in Earth\u2019s magnetic field is under way: Kp 6 out of 9.',
    );
    expect(spaceWeatherHeadline(null, null, NOW)).toBe('');
  });

  it('words the field by NOAA\u2019s storm level when our rounding of Kp would say otherwise', () => {
    const reading = (kpValue: number, storm: number | null): KpData => ({
      ...kp,
      readings: [{ at: '2026-12-12T15:00:00.000Z', kp: kpValue, kind: 'observed', storm }],
    });
    // NOAA: G1 at Kp 4.3; our rounding alone would say "unsettled".
    expect(spaceWeatherHeadline(reading(4.33, 1), null, NOW)).toBe(
      'A minor storm in Earth\u2019s magnetic field is under way: Kp 4.3 out of 9.',
    );
    // No storm from NOAA at Kp 4.7: never "the field is a minor storm".
    expect(spaceWeatherHeadline(reading(4.67, null), null, NOW)).toBe(
      'Earth\u2019s magnetic field is unsettled: Kp 4.7 out of 9.',
    );
  });
});

describe('guided tour', () => {
  const outlook = auroraOutlook(newYork, kp.readings, NOW);
  const tour = buildSpaceTour({ kp, cme, placeName: 'New York', outlook }, fmt, NOW);

  it('visits the week\u2019s real eruptions, then Earth, then the visitor\u2019s own sky', () => {
    expect(tour.map((s) => [s.id, s.view])).toEqual([
      ['overview', 'sun'],
      ['fastest', 'sun'],
      ['earthbound', 'sun'],
      ['elsewhere', 'sun'],
      ['kp-now', 'aurora'],
      ['tonight', 'aurora'],
      ['handoff', undefined],
    ]);
    const stop = (id: string) => tour.find((s) => s.id === id)!;
    expect(stop('overview').caption).toContain('15 clouds of hot gas in the past 7 days');
    expect(stop('fastest')).toMatchObject({
      label: 'Fastest this week',
      focusId: '2026-12-05T14:36:00-CME-001',
    });
    expect(stop('fastest').caption).toBe(
      'The fastest left on day 2026-12-05 at 936 km/s. That pace would take you from New York to London in 6 seconds, and from the Sun to Earth in about 2 days.',
    );
    expect(stop('earthbound').caption).toContain(
      'brushing past Earth, not hitting it squarely, around weekday 2026-12-13, 3 days after it left the Sun',
    );
    // The timeline goes to the arrival itself.
    expect(new Date(stop('earthbound').timeMs!).toISOString()).toBe('2026-12-13T16:00:00.000Z');
    expect(stop('elsewhere').caption).toBe(
      'This one misses Earth. NASA\u2019s model has it reaching Mars instead on day 2026-12-18, 6 days after it left the Sun.',
    );
    expect(stop('kp-now').caption).toContain('calm: Kp 1 on a scale of 0 to 9');
    expect(stop('kp-now').caption).toContain('about level with Reykjav\u00edk');
    expect(stop('tonight').label).toBe('Aurora tonight \u00b7 New York');
    expect(stop('tonight').caption).toMatch(/^Unlikely\. .* you would need about Kp 7 or more\.$/);
    expect(tour.at(-1)!.caption).toContain('change the place');
  });

  it('shows each eruption while its shell is in the picture', () => {
    for (const s of tour.filter((x) => x.focusId)) {
      const e = cme.eruptions.find((x) => x.id === s.focusId)!;
      expect(canDraw(e), s.id).toBe(true);
      const au = eruptionDistanceAu(e, s.timeMs!);
      expect(au, s.id).toBeGreaterThan(0.3);
      expect(au, s.id).toBeLessThanOrEqual(1.001);
    }
  });

  it('stays between 4 and 7 stops, and calm, whatever has arrived', () => {
    const quiet: CmeData = { ...cme, eruptions: [] };
    const none: CmeData = {
      ...cme,
      eruptions: cme.eruptions.map((e) => ({ ...e, earth: 'none', earthArrivalAt: null })),
    };
    const cases = [
      tour,
      buildSpaceTour({ kp, cme: none, placeName: 'New York', outlook }, fmt, NOW),
      buildSpaceTour({ kp, cme: quiet, placeName: 'New York', outlook }, fmt, NOW),
      buildSpaceTour({ kp, cme: null, placeName: 'New York', outlook }, fmt, NOW),
      buildSpaceTour({ kp: null, cme, placeName: 'New York', outlook: null }, fmt, NOW),
      // Part of the data, in a quiet week: facts that need no data fill in.
      buildSpaceTour({ kp: null, cme: quiet, placeName: 'New York', outlook: null }, fmt, NOW),
      buildSpaceTour({ kp, cme: null, placeName: 'New York', outlook: null }, fmt, NOW),
    ];
    for (const stops of cases) {
      expect(stops.length).toBeGreaterThanOrEqual(4);
      expect(stops.length).toBeLessThanOrEqual(7);
      expect(stops.at(-1)!.id).toBe('handoff');
      for (const s of stops) expect(s.caption, s.id).not.toMatch(ALARMIST);
    }
    expect(cases[1]!.find((s) => s.id === 'earthbound')!.caption).toContain(
      'None of them is expected to reach Earth',
    );
    expect(cases[2]![0]!.caption).toContain('No eruptions have left the Sun');
    expect(cases[5]!.map((s) => s.id)).toEqual(['overview', 'light', 'scale', 'handoff']);
    expect(cases[5]![1]!.caption).toBe(
      'Light from the Sun reaches Earth in 8 minutes. A cloud leaving the Sun at 1000 km/s would take about 1.5 days to cross the same gap.',
    );
    expect(cases[5]![2]!.caption).toContain('about 11,700 Earths side by side');
    expect(cases[6]!.map((s) => s.id)).toEqual(['kp-now', 'kp-peak', 'kp-scale', 'handoff']);
    expect(
      buildSpaceTour({ kp: null, cme: null, placeName: 'x', outlook: null }, fmt, NOW),
    ).toEqual([]);
  });
});
