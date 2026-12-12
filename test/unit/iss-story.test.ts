// The space station page's maths and words: where the station is, what the
// crew can see, when it can be seen from a place, and the guided tour.
// Recorded orbit only; the clock is the moment it was recorded.
import { describe, expect, it } from 'vitest';
import { sunAltitudeDeg as roughSunAltitudeDeg } from '../../src/shared/aurora.ts';
import {
  heightAsJourney,
  horizonKm,
  issOccupied,
  REFERENCE,
  shareOfEarthInView,
  sizeComparison,
  viewFromOrbit,
} from '../../src/shared/compare.ts';
import { EARTH_RADIUS_KM } from '../../src/shared/constants.ts';
import {
  circleAround,
  destination,
  distanceKm,
  terminatorLatitudeDeg,
  toUnitVector,
  type LatLon,
} from '../../src/shared/geo.ts';
import { GLOSSARY } from '../../src/shared/glossary.ts';
import {
  elevationWords,
  hiddenPassNote,
  issHeadline,
  nearestPlace,
  passDirections,
  sceneDescription,
  SIGHTING_CAVEAT,
  sightings,
  viewWords,
  whereWords,
  type IssFormat,
} from '../../src/shared/iss-story.ts';
import { buildIssTour, westwardShiftDeg } from '../../src/shared/iss-tour.ts';
import { orbitMinutes } from '../../src/shared/iss.ts';
import {
  bearingDeg,
  compassWord,
  createOrbit,
  findPasses,
  groundTrack,
  highestPossibleElevationDeg,
  nextLightChange,
  PASS_MIN_ELEVATION_DEG,
  PASS_MIN_VISIBLE_MS,
  PASS_SUN_BELOW_DEG,
  subsolarPoint,
  sunAltitudeDeg,
  type PassWindow,
} from '../../src/shared/orbit.ts';
import { placeForTimeZone, type Place } from '../../src/shared/places.ts';
import { formatSpeedPerHour, formatSpeedPerSecond, quantityText } from '../../src/shared/units.ts';
import { fixtureIss } from './fixtures.ts';

const ALARMIST = /danger|threat|doom|killer|terrif|catastroph|devastat|warning|!/i;
const DEG = Math.PI / 180;
const data = fixtureIss();
const orbit = createOrbit(data.elements);
const NOW = Date.parse('2026-12-12T20:00:00Z');
const at = orbit.at(NOW)!;
const city = (zone: string): Place => placeForTimeZone(zone)!;
const fmt: IssFormat = {
  km: (km) => `${Math.round(km)} km`,
  speed: (kms) => `${Math.round(kms * 3600)} km/h`,
  clock: (ms) => `clock(${new Date(ms).toISOString().slice(11, 16)})`,
  when: (ms) => `when(${new Date(ms).toISOString().slice(0, 16)})`,
};
const dot = (a: LatLon, b: LatLon): number => {
  const va = toUnitVector(a);
  const vb = toUnitVector(b);
  return va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2];
};

describe('where the station is', () => {
  it('places it from the recorded orbit', () => {
    expect(at.lat).toBeCloseTo(26.2, 1);
    expect(at.lon).toBeCloseTo(-88.39, 1);
    expect(at.altKm).toBeCloseTo(413.6, 0);
    expect(at.speedKms).toBeCloseTo(7.669, 2);
  });

  it('stays inside the heights and speed NASA gives for it', () => {
    // NASA: "an altitude of between 370-460 km", "17,500 mph (28,000 kph)".
    for (const p of groundTrack(orbit, NOW, NOW + 24 * 3_600_000, 600_000)) {
      expect(p.altKm).toBeGreaterThan(370);
      expect(p.altKm).toBeLessThan(460);
      expect(p.speedKms * 3600).toBeGreaterThan(27_000);
      expect(p.speedKms * 3600).toBeLessThan(28_500);
      expect(Math.abs(p.lat)).toBeLessThanOrEqual(data.elements.INCLINATION + 0.3);
    }
  });

  it('comes back to nearly the same latitude one lap later, further west', () => {
    const lap = orbit.at(NOW + orbitMinutes(data) * 60_000)!;
    expect(lap.lat).toBeCloseTo(at.lat, 0);
    const west = (((at.lon - lap.lon) % 360) + 360) % 360;
    expect(west).toBeCloseTo(westwardShiftDeg(data), 0);
    expect(westwardShiftDeg(data)).toBeGreaterThan(22);
    expect(westwardShiftDeg(data)).toBeLessThan(24);
  });

  it('draws a path with no gaps', () => {
    const track = groundTrack(orbit, NOW, NOW + orbitMinutes(data) * 60_000, 30_000);
    expect(track.length).toBeGreaterThan(180);
    for (let i = 1; i < track.length; i++) {
      // 30 seconds at 7.7 km/s, less the ground turning underneath.
      expect(distanceKm(track[i - 1]!, track[i]!)).toBeLessThan(240);
    }
    expect(track.at(-1)!.ms).toBe(NOW + orbitMinutes(data) * 60_000);
  });

  it('is in shadow exactly when the Earth is between it and the Sun', () => {
    let lit = 0;
    let dark = 0;
    for (const p of groundTrack(orbit, NOW, NOW + 2 * 93 * 60_000, 60_000)) {
      // Angle at Earth's centre between the station and the point opposite the Sun.
      const sun = subsolarPoint(p.ms);
      const fromAntiSun = Math.acos(-dot(p, sun)) / DEG;
      const shadowHalfWidth = Math.asin(EARTH_RADIUS_KM / (EARTH_RADIUS_KM + p.altKm)) / DEG;
      // Leave the edge itself alone: this check treats the Sun as a point.
      if (Math.abs(fromAntiSun - shadowHalfWidth) < 2) continue;
      expect(p.sunlit, new Date(p.ms).toISOString()).toBe(fromAntiSun > shadowHalfWidth);
      if (p.sunlit) lit++;
      else dark++;
    }
    expect(lit).toBeGreaterThan(60);
    expect(dark).toBeGreaterThan(30);
  });

  it('finds the next change between sunlight and shadow to the second', () => {
    const change = nextLightChange(orbit, NOW)!;
    expect(change).toBeGreaterThan(NOW);
    expect(change - NOW).toBeLessThan(93 * 60_000);
    expect(orbit.at(change - 2000)!.sunlit).toBe(at.sunlit);
    expect(orbit.at(change + 2000)!.sunlit).toBe(!at.sunlit);
  });
});

describe('the Sun', () => {
  it('agrees with the simpler Sun the aurora page uses', () => {
    for (const zone of ['America/New_York', 'Asia/Tokyo', 'Australia/Sydney']) {
      for (let h = 0; h < 24; h += 3) {
        const ms = NOW + h * 3_600_000;
        expect(
          Math.abs(sunAltitudeDeg(city(zone), ms) - roughSunAltitudeDeg(city(zone), ms)),
        ).toBeLessThan(2);
      }
    }
  });

  it('is overhead at the subsolar point, in the southern tropics in December', () => {
    const sun = subsolarPoint(NOW);
    expect(sun.lat).toBeLessThan(-22.5);
    expect(sun.lat).toBeGreaterThan(-23.5);
    expect(sunAltitudeDeg(sun, NOW)).toBeGreaterThan(89.5);
    // 20:00 UTC: local noon is about 120 degrees west.
    expect(sun.lon).toBeGreaterThan(-124);
    expect(sun.lon).toBeLessThan(-118);
  });
});

describe('looking up from a place', () => {
  it('agrees with plain spherical geometry', () => {
    // Elevation from the angle at Earth's centre between place and station.
    const place = city('America/Chicago');
    for (const p of groundTrack(orbit, NOW, NOW + 3 * 3_600_000, 120_000)) {
      const look = orbit.look(place, p.ms)!;
      const gap = Math.acos(dot(place, p));
      const r = EARTH_RADIUS_KM + p.altKm;
      const expected = Math.atan2(r * Math.cos(gap) - EARTH_RADIUS_KM, r * Math.sin(gap)) / DEG;
      // The library uses the flattened Earth; a sphere differs by a fraction of a degree.
      expect(Math.abs(look.elevationDeg - expected)).toBeLessThan(0.6);
      if (look.elevationDeg > 5) {
        const direct = (bearingDeg(place, p) - look.azimuthDeg + 540) % 360;
        expect(Math.abs(direct - 180)).toBeLessThan(2);
      }
    }
  });

  it('puts it straight overhead for someone standing under it', () => {
    const look = orbit.look(at, NOW)!;
    expect(look.elevationDeg).toBeGreaterThan(89);
    expect(look.rangeKm).toBeCloseTo(at.altKm, -1);
  });
});

describe('passes', () => {
  const places = ['America/New_York', 'Europe/London', 'Asia/Tokyo', 'Australia/Sydney'].map(city);

  it('lists only passes that climb above the minimum height', () => {
    for (const place of places) {
      const passes = findPasses(orbit, place, NOW);
      expect(passes.length).toBeGreaterThan(8);
      let previous = 0;
      for (const pass of passes) {
        expect(pass.peakElevationDeg).toBeGreaterThanOrEqual(PASS_MIN_ELEVATION_DEG);
        expect(pass.riseMs).toBeLessThanOrEqual(pass.peakMs);
        expect(pass.peakMs).toBeLessThanOrEqual(pass.setMs);
        expect(pass.setMs - pass.riseMs).toBeLessThan(8 * 60_000);
        // Never two in one lap.
        expect(pass.riseMs - previous).toBeGreaterThan(80 * 60_000);
        previous = pass.riseMs;
        expect(pass.visible === null).toBe(pass.hidden !== null);
      }
    }
  });

  it('calls a pass visible only while the sky is dark and the station is lit', () => {
    let checked = 0;
    for (const place of places) {
      for (const pass of findPasses(orbit, place, NOW)) {
        const w = pass.visible;
        if (!w) continue;
        checked++;
        expect(w.endMs - w.startMs).toBeGreaterThanOrEqual(PASS_MIN_VISIBLE_MS);
        expect(w.startMs).toBeGreaterThanOrEqual(pass.riseMs);
        expect(w.endMs).toBeLessThanOrEqual(pass.setMs);
        for (const ms of [w.startMs, w.peakMs, w.endMs]) {
          expect(sunAltitudeDeg(place, ms)).toBeLessThanOrEqual(PASS_SUN_BELOW_DEG);
          expect(orbit.at(ms)!.sunlit).toBe(true);
          expect(orbit.look(place, ms)!.elevationDeg).toBeGreaterThanOrEqual(
            PASS_MIN_ELEVATION_DEG,
          );
        }
        expect(w.peakElevationDeg).toBeGreaterThanOrEqual(w.startElevationDeg);
        expect(w.peakElevationDeg).toBeGreaterThanOrEqual(w.endElevationDeg);
        // NASA: sightings come "within a few hours before or after sunrise or sunset".
        expect(sunAltitudeDeg(place, w.peakMs)).toBeGreaterThan(-45);
      }
    }
    expect(checked).toBeGreaterThan(5);
  });

  it('finds the recorded week\u2019s first sighting from New York before dawn on the 13th', () => {
    const first = findPasses(orbit, city('America/New_York'), NOW).find((p) => p.visible)!;
    const w = first.visible!;
    expect(new Date(w.startMs).toISOString().slice(0, 13)).toBe('2026-12-13T11');
    expect(w.peakElevationDeg).toBeGreaterThan(75);
    expect(compassWord(w.startAzimuthDeg)).toBe('south-west');
    expect(compassWord(w.endAzimuthDeg)).toBe('north-east');
  });

  it('agrees with an independent predictor for the recorded week', () => {
    // Heavens-Above's visible passes for New York (40.7128 N, 74.0060 W), read
    // on 2026-12-12: start, highest point and end, with the height at the
    // highest point. https://heavens-above.com/PassSummary.aspx?satid=25544
    // Its 53-second pass on the 15th at 04:30 is shorter than we list.
    const theirs = [
      ['2026-12-13T11:01:52Z', '2026-12-13T11:05:13Z', '2026-12-13T11:08:34Z', 83],
      ['2026-12-14T10:16:11Z', '2026-12-14T10:17:00Z', '2026-12-14T10:20:13Z', 45],
      ['2026-12-15T11:03:47Z', '2026-12-15T11:05:29Z', '2026-12-15T11:08:39Z', 38],
    ] as const;
    const ours = findPasses(orbit, { lat: 40.7128, lon: -74.006 }, NOW)
      .map((p) => p.visible)
      .filter((w) => w !== null);
    expect(ours).toHaveLength(theirs.length);
    theirs.forEach(([start, peak, end, height], i) => {
      const w = ours[i]!;
      // We step in 5 seconds; they print whole seconds and whole degrees.
      expect(Math.abs(w.startMs - Date.parse(start))).toBeLessThanOrEqual(10_000);
      expect(Math.abs(w.peakMs - Date.parse(peak))).toBeLessThanOrEqual(10_000);
      expect(Math.abs(w.endMs - Date.parse(end))).toBeLessThanOrEqual(10_000);
      expect(Math.abs(w.peakElevationDeg - height)).toBeLessThanOrEqual(1);
    });
  });

  it('says why a pass cannot be seen', () => {
    const sydney = findPasses(orbit, city('Australia/Sydney'), NOW);
    expect(sydney.every((p) => p.visible === null)).toBe(true);
    expect(sydney.some((p) => p.hidden === 'daylight')).toBe(true);
    expect(sydney.some((p) => p.hidden === 'shadow')).toBe(true);
    for (const pass of sydney) {
      if (pass.hidden === 'shadow') {
        expect(sunAltitudeDeg(city('Australia/Sydney'), pass.peakMs)).toBeLessThanOrEqual(
          PASS_SUN_BELOW_DEG,
        );
      }
    }
  });

  it('knows how high it can ever get from far north', () => {
    expect(highestPossibleElevationDeg(40, 51.63, 414)).toBe(90);
    expect(highestPossibleElevationDeg(-51.63, 51.63, 414)).toBe(90);
    const reykjavik = highestPossibleElevationDeg(64.1, 51.63, 414);
    expect(reykjavik).toBeGreaterThan(5);
    expect(reykjavik).toBeLessThan(12);
    // Past the point where it drops below the horizon for good.
    expect(highestPossibleElevationDeg(80, 51.63, 414)).toBeLessThan(0);
  });

  it('names compass directions', () => {
    expect(compassWord(0)).toBe('north');
    expect(compassWord(44)).toBe('north-east');
    expect(compassWord(225)).toBe('south-west');
    expect(compassWord(350)).toBe('north');
    expect(compassWord(-90)).toBe('west');
    expect(bearingDeg({ lat: 0, lon: 0 }, { lat: 10, lon: 0 })).toBeCloseTo(0, 5);
    expect(bearingDeg({ lat: 0, lon: 0 }, { lat: 0, lon: 10 })).toBeCloseTo(90, 5);
  });
});

describe('comparisons', () => {
  it('works out how far the crew can see', () => {
    // From a metre and a half up, the horizon is under 5 km away.
    expect(horizonKm(0.0017)).toBeGreaterThan(4);
    expect(horizonKm(0.0017)).toBeLessThan(5);
    expect(horizonKm(414)).toBeGreaterThan(2200);
    expect(horizonKm(414)).toBeLessThan(2300);
    expect(shareOfEarthInView(414)).toBeCloseTo(0.0305, 3);
    // From very far away, half the globe.
    expect(shareOfEarthInView(1e9)).toBeCloseTo(0.5, 3);
    const view = viewFromOrbit(414);
    expect(view.percent).toBe('3.1');
    expect(view.reachText).toMatch(/^about .*the distance from/);
  });

  it('pictures the height, the size and the years lived aboard', () => {
    expect(heightAsJourney(414)).toBe('about the distance from London to Paris, straight up');
    expect(sizeComparison(REFERENCE.issLengthM.value).text).toBe(
      'about the size of a football pitch',
    );
    expect(issOccupied(NOW).years).toBe(26);
    expect(issOccupied(Date.parse('2026-10-31T00:00:00Z')).years).toBe(25);
    expect(quantityText(formatSpeedPerHour(7.669, 'metric'))).toBe('27,600 km/h');
    expect(quantityText(formatSpeedPerHour(7.669, 'imperial'))).toBe('17,200 mph');
    expect(quantityText(formatSpeedPerSecond(7.669, 'metric'))).toBe('7.67 km/s');
    expect(quantityText(formatSpeedPerSecond(7.669, 'imperial'))).toBe('4.77 mi/s');
  });

  it('gives a source for every reference value it uses', () => {
    for (const key of [
      'civilTwilightSunAltitudeDeg',
      'issLengthM',
      'issOccupiedSince',
      'issCrew',
    ] as const) {
      expect(REFERENCE[key].source, key).toMatch(/^https:\/\//);
    }
    expect(PASS_SUN_BELOW_DEG).toBe(-6);
  });
});

describe('geometry helpers', () => {
  it('walks a given angle on a given bearing', () => {
    const north = destination({ lat: 10, lon: 20 }, 0, 30);
    expect(north.lat).toBeCloseTo(40, 6);
    expect(north.lon).toBeCloseTo(20, 6);
    const east = destination({ lat: 0, lon: 170 }, 90, 20);
    expect(east.lat).toBeCloseTo(0, 6);
    expect(east.lon).toBeCloseTo(-170, 6);
  });

  it('draws a circle whose every point is the same distance from the centre', () => {
    const centre = { lat: 48, lon: 175 };
    for (const p of circleAround(centre, 20, 24)) {
      expect(distanceKm(centre, p)).toBeCloseTo(20 * DEG * EARTH_RADIUS_KM, 0);
      expect(p.lon).toBeGreaterThanOrEqual(-180);
      expect(p.lon).toBeLessThanOrEqual(180);
    }
  });

  it('finds the edge of night where the Sun is on the horizon', () => {
    const sun = subsolarPoint(NOW);
    for (const lon of [-170, -60, 0, 45, 130]) {
      const lat = terminatorLatitudeDeg(lon, sun);
      expect(Math.abs(Math.asin(dot({ lat, lon }, sun)) / DEG)).toBeLessThan(0.01);
    }
  });
});

describe('words', () => {
  it('says where it is by the nearest city', () => {
    const near = nearestPlace(at);
    expect(near.km).toBeGreaterThan(0);
    expect(whereWords(at, fmt)).toBe(
      `${Math.round(near.km)} km ${compassWord(near.bearingDeg)} of ${near.place.name}`,
    );
    const paris = city('Europe/Paris');
    expect(whereWords(paris, fmt)).toBe('over Paris');
    expect(nearestPlace(paris).place.name).toBe('Paris');
  });

  it('writes a headline with a unit on every number', () => {
    const text = issHeadline(at, fmt);
    expect(text).toMatch(
      /^The International Space Station is 414 km above the Earth right now, .+, moving at 27609 km\/h\.$/,
    );
    expect(text).not.toMatch(ALARMIST);
  });

  it('describes the 3D view for someone who cannot see it', () => {
    const text = sceneDescription(at, 'Chicago', fmt);
    expect(text).toContain('414 km up');
    expect(text).toContain(at.sunlit ? 'in sunlight' : 'in Earth\u2019s shadow');
    expect(text).toContain('Chicago');
    expect(viewWords(at.altKm, fmt)).toBe(
      'about 2236 km in every direction: about 3% of the Earth at once',
    );
  });

  it('turns degrees into words for the sky', () => {
    expect(elevationWords(85)).toBe('almost straight overhead');
    expect(elevationWords(65)).toBe('high overhead');
    expect(elevationWords(45)).toBe('about halfway up the sky');
    expect(elevationWords(25)).toBe('about a third of the way up the sky');
    expect(elevationWords(12)).toBe('low in the sky');
  });

  const window = (changes: Partial<PassWindow> = {}): PassWindow => ({
    startMs: NOW,
    endMs: NOW + 6 * 60_000,
    peakMs: NOW + 3 * 60_000,
    peakElevationDeg: 82,
    startAzimuthDeg: 225,
    endAzimuthDeg: 45,
    startElevationDeg: 10,
    endElevationDeg: 10,
    appearsFromShadow: false,
    fadesIntoShadow: false,
    ...changes,
  });

  it('gives directions for a pass', () => {
    expect(passDirections(window())).toBe(
      'Look south-west. It climbs almost straight overhead (82\u00b0) and crosses to the north-east in about 6 minutes.',
    );
    expect(passDirections(window({ fadesIntoShadow: true, peakElevationDeg: 45 }))).toBe(
      'Look south-west. It climbs about halfway up the sky (45\u00b0) and fades into Earth\u2019s shadow in the north-east after about 6 minutes.',
    );
    expect(
      passDirections(window({ appearsFromShadow: true, endMs: NOW + 70_000, endAzimuthDeg: 230 })),
    ).toBe(
      'It comes out of Earth\u2019s shadow in the south-west, already part-way up the sky. It climbs almost straight overhead (82\u00b0) and is gone again after about 1 minute.',
    );
  });

  const answer = (zone: string) => {
    const place = city(zone);
    return sightings(
      {
        passes: findPasses(orbit, place, NOW),
        placeName: place.name,
        latitudeDeg: place.lat,
        inclinationDeg: data.elements.INCLINATION,
        altKm: at.altKm,
      },
      fmt,
    );
  };

  it('answers "when can I see it?" three ways', () => {
    const newYork = answer('America/New_York');
    expect(newYork.level).toBe('soon');
    expect(newYork.title).toMatch(/^When\(2026-12-13T11:0\d\)$/);
    expect(newYork.reason).toContain('Look south-west');
    expect(newYork.reason).toContain('no flashing lights');
    expect(newYork.visible).toHaveLength(3);
    expect(hiddenPassNote(newYork)).toMatch(
      /^It also passes over \d+ more times in these 3 days, in daylight or while it is in Earth\u2019s shadow, when it cannot be seen\.$/,
    );

    const sydney = answer('Australia/Sydney');
    expect(sydney.level).toBe('none');
    expect(sydney.title).toBe('Not in the next 3 days');
    expect(sydney.reason).toMatch(
      /^The station passes over Sydney 12 times in the next 3 days, but \d+ in daylight and \d+ while it is in Earth\u2019s shadow, when it cannot be seen\. That changes from week to week\.$/,
    );
    expect(hiddenPassNote(sydney)).toBe('');

    const reykjavik = answer('Atlantic/Reykjavik');
    expect(reykjavik.level).toBe('never');
    expect(reykjavik.title).toBe('Too far north to see it well');
    expect(reykjavik.reason).toContain('never climbs more than about 10\u00b0');
    expect(reykjavik.reason).toContain('latitude 51.6\u00b0');
  });

  it('never promises a sighting', () => {
    for (const zone of ['America/New_York', 'Australia/Sydney', 'Atlantic/Reykjavik']) {
      const a = answer(zone);
      expect(`${a.title} ${a.reason}`).not.toMatch(ALARMIST);
      expect(`${a.title} ${a.reason}`).not.toMatch(/\bwill see\b|guarantee/i);
    }
    expect(SIGHTING_CAVEAT).toContain('estimate');
    expect(SIGHTING_CAVEAT).toContain('clouds');
    expect(SIGHTING_CAVEAT).toContain(`${PASS_MIN_ELEVATION_DEG}\u00b0`);
  });
});

describe('guided tour', () => {
  const tourFor = (zone: string) => {
    const place = city(zone);
    return buildIssTour(
      {
        data,
        orbit,
        placeName: place.name,
        sightings: sightings(
          {
            passes: findPasses(orbit, place, NOW),
            placeName: place.name,
            latitudeDeg: place.lat,
            inclinationDeg: data.elements.INCLINATION,
            altKm: at.altKm,
          },
          fmt,
        ),
      },
      fmt,
      NOW,
    );
  };

  it('has 4 to 7 stops, each with a real number, and ends by handing over', () => {
    for (const zone of ['America/New_York', 'Australia/Sydney', 'Atlantic/Reykjavik']) {
      const stops = tourFor(zone);
      expect(stops.length).toBeGreaterThanOrEqual(4);
      expect(stops.length).toBeLessThanOrEqual(7);
      expect(stops.at(-1)!.id).toBe('handoff');
      expect(new Set(stops.map((s) => s.id)).size).toBe(stops.length);
      for (const stop of stops) {
        expect(stop.caption, stop.id).not.toMatch(ALARMIST);
        expect(stop.caption.length, stop.id).toBeLessThan(420);
        if (stop.id !== 'handoff' && stop.id !== 'sighting') {
          expect(stop.caption, stop.id).toMatch(/\d/);
        }
      }
    }
  });

  it('builds its captions from the orbit', () => {
    const stops = Object.fromEntries(tourFor('America/New_York').map((s) => [s.id, s]));
    expect(stops['overview']!.caption).toContain('414 km up');
    expect(stops['overview']!.caption).toContain('London to Paris');
    expect(stops['speed']!.caption).toContain('27609 km/h');
    expect(stops['speed']!.caption).toContain('93 minutes');
    expect(stops['speed']!.caption).toContain('15.5 times a day');
    expect(stops['track']!.caption).toMatch(/about 25\d\d km further west/);
    expect(stops['view']!.caption).toContain('about 3% of the Earth');
    expect(stops['light']!.caption).toMatch(/At clock\(\d\d:\d\d\)/);
    expect(stops['light']!.timeMs).toBe(nextLightChange(orbit, NOW));
    expect(stops['sighting']!.label).toBe('From New York');
    expect(stops['sighting']!.caption).toContain('when(2026-12-13T11:0');
    expect(stops['sighting']!.focusId).toBe('place');
    expect(stops['sighting']!.timeMs).toBeGreaterThan(NOW);
  });

  it('still has a place stop when nothing can be seen', () => {
    const stops = Object.fromEntries(tourFor('Australia/Sydney').map((s) => [s.id, s]));
    expect(stops['sighting']!.caption).toContain('passes over Sydney 12 times');
    expect(stops['sighting']!.timeMs).toBeNull();
  });
});

describe('glossary for this page', () => {
  it('explains where positions come from and why sightings are near dawn and dusk', () => {
    expect(GLOSSARY.issOrbitData.body).toContain('nothing here is a live signal');
    expect(GLOSSARY.visiblePass.body).toContain('sunlight bouncing off it');
    expect(GLOSSARY.degreesUp.body).toContain('straight overhead is 90\u00b0');
    expect(GLOSSARY.issViewReal.body).toContain('drawn to scale');
  });
});
