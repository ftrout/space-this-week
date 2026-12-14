// The guided tour: 4 to 7 camera stops, each pairing one real data point
// with one plain-language caption. Built from live data, so it is different
// every week. Pure: formatting that depends on the visitor (units, time
// zone) is passed in.
import {
  airlinerTime,
  earthsInARow,
  sizeComparison,
  timesAroundEarth,
  tripAtSpeed,
} from './compare.ts';
import { formatLd, isCertainMiss } from './headline.ts';
import { findSuperlatives, SUPERLATIVE_LABEL, typicalDiameterM } from './superlatives.ts';
import type { AsteroidsData, Flyby } from './types.ts';

export interface TourFormat {
  /** "227,000 km" in the visitor's units. */
  distance(km: number): string;
  /** "12\u201327 m" in the visitor's units. */
  size(minM: number, maxM: number): string;
  /** "7.4 km/s" in the visitor's units. */
  speed(kms: number): string;
  /** "Monday" in the visitor's time zone. */
  weekday(iso: string): string;
}

export interface TourStop {
  /** Names the stop: 'overview', 'closest', 'handoff' and so on. */
  id: string;
  /** Short label above the caption, e.g. "Closest this week". */
  label: string;
  caption: string;
  /** The thing to fly the camera to, or null for the wide view. */
  focusId: string | null;
  /** Moment to set the timeline to, or null to leave it alone. */
  timeMs: number | null;
  /** On a page with more than one view, the view this stop is about. */
  view?: 'globe' | 'photo' | 'sun' | 'aurora';
}

const moonDistances = (f: Flyby): string => {
  const ld = formatLd(f.missLd);
  return `${ld} Moon ${ld === '1.0' ? 'distance' : 'distances'}`;
};

const atApproach = (f: Flyby): Pick<TourStop, 'focusId' | 'timeMs'> => ({
  focusId: f.id,
  timeMs: Date.parse(f.approachAt),
});

export function buildAsteroidTour(data: AsteroidsData, fmt: TourFormat): TourStop[] {
  const { flybys } = data;
  const { closest, largest, fastest } = findSuperlatives(flybys);
  if (!closest) return [];

  const stops: TourStop[] = [];
  const featured = new Set<string>();
  const n = flybys.length;
  const these = n === 1 ? '1 asteroid passes' : `${n} asteroids pass`;

  stops.push({
    id: 'overview',
    label: 'This week',
    caption:
      `${these} Earth in the next 7 days.` +
      (flybys.every(isCertainMiss)
        ? n === 1
          ? ' It misses.'
          : ' Every one of them misses.'
        : '') +
      ' The rings mark 1, 10 and 100 Moon distances.',
    focusId: null,
    timeMs: null,
  });

  const earths = earthsInARow(closest.missKm);
  const gap =
    closest.missLd >= 1
      ? `That is ${timesAroundEarth(closest.missKm).text}.`
      : earths === 1
        ? 'That is inside the Moon\u2019s orbit, and still about one Earth\u2019s width away.'
        : `That is inside the Moon\u2019s orbit, and still about ${earths} Earths away, side by side.`;
  stops.push({
    id: 'closest',
    label: SUPERLATIVE_LABEL.closest,
    caption: `${closest.name} comes closest: ${moonDistances(closest)} (${fmt.distance(closest.missKm)}) on ${fmt.weekday(closest.approachAt)}. ${gap}`,
    ...atApproach(closest),
  });
  featured.add(closest.id);

  const largeM = largest && typicalDiameterM(largest);
  if (largest && largeM && !featured.has(largest.id)) {
    stops.push({
      id: 'largest',
      label: SUPERLATIVE_LABEL.largest,
      caption:
        `${largest.name} is the biggest visitor, ${largest.diameterMeasured ? '' : 'roughly '}` +
        `${fmt.size(largest.diameterMinM!, largest.diameterMaxM!)} across: ${sizeComparison(largeM).text}. ` +
        `It stays ${moonDistances(largest)} away, about ${airlinerTime(largest.missKm).text}.`,
      ...atApproach(largest),
    });
    featured.add(largest.id);
  }

  if (fastest && !featured.has(fastest.id)) {
    stops.push({
      id: 'fastest',
      label: SUPERLATIVE_LABEL.fastest,
      caption: `${fastest.name} is the fastest, at ${fmt.speed(fastest.speedKms)} relative to Earth. That pace would take you from ${tripAtSpeed(fastest.speedKms).text}.`,
      ...atApproach(fastest),
    });
    featured.add(fastest.id);
  }

  const hazardous = flybys.filter((f) => f.hazardous);
  const nearest = hazardous.reduce<Flyby | null>(
    (a, f) => (!a || f.missKm < a.missKm ? f : a),
    null,
  );
  if (nearest) {
    const count =
      n === 1
        ? 'It carries'
        : hazardous.length === 1
          ? 'One of them carries'
          : `${hazardous.length} of them carry`;
    stops.push({
      id: 'hazardous',
      label: 'Potentially hazardous',
      caption:
        `${count} the label \u201cpotentially hazardous\u201d. It describes size and orbit, not this week: ` +
        `${hazardous.length === 1 ? 'it' : `the nearest, ${nearest.name},`} stays ${moonDistances(nearest)} away.`,
      ...atApproach(nearest),
    });
  } else {
    stops.push({
      id: 'hazardous',
      label: 'Potentially hazardous',
      caption:
        'None of this week\u2019s visitors is on the \u201cpotentially hazardous\u201d list, a catalogue label for large asteroids whose orbits come near Earth\u2019s.',
      focusId: null,
      timeMs: null,
    });
  }

  // Provisional designations start with the discovery year: "2026 XT4". The
  // window starts on the day of the fetch, so no designation is newer. The
  // year is named, as "this year" would be wrong when read after New Year.
  const year = data.windowStart.slice(0, 4);
  const fresh = flybys.filter((f) => f.id.startsWith(`${year} `)).length;
  if (fresh >= 2) {
    stops.push({
      id: 'new',
      label: 'New discoveries',
      caption: `${fresh} of these ${n} were first found in ${year}. Survey telescopes now find thousands of new near-Earth asteroids every year.`,
      focusId: null,
      timeMs: null,
    });
  }

  stops.push({
    id: 'handoff',
    label: 'Your turn',
    caption:
      'Drag to look around, press play to watch the week unfold, or pick any asteroid to see its story.',
    focusId: null,
    timeMs: null,
  });
  return stops;
}
