// The guided tour of the space station page: 4 to 7 stops built from the
// station's orbit at this moment. Pure: anything that depends on the visitor
// (units, time zone, place) is passed in.
import { journeyComparison, viewFromOrbit } from './compare.ts';
import { EARTH_RADIUS_KM } from './constants.ts';
import {
  heightComparison,
  speedComparison,
  whereWords,
  type IssFormat,
  type Sightings,
} from './iss-story.ts';
import { lapsPerDay, orbitMinutes } from './iss.ts';
import { nextLightChange, type Orbit } from './orbit.ts';
import type { TourStop } from './tour.ts';
import type { IssData } from './types.ts';

/** How long the Earth takes to turn once against the stars, minutes. */
const SIDEREAL_DAY_MIN = 1436.07;

/** How far west each lap crosses the equator compared with the one before, degrees. */
export const westwardShiftDeg = (data: IssData): number =>
  (360 * orbitMinutes(data)) / SIDEREAL_DAY_MIN;

export interface IssTourInput {
  data: IssData;
  orbit: Orbit;
  placeName: string;
  sightings: Sightings;
}

/** Things the tour can point the camera at. */
export const TOUR_FOCUS = { station: 'station', place: 'place' } as const;

export function buildIssTour(input: IssTourInput, fmt: IssFormat, nowMs: number): TourStop[] {
  const { data, orbit, placeName, sightings } = input;
  const now = orbit.at(nowMs);
  if (!now) return [];
  const minutes = Math.round(orbitMinutes(data));
  const laps = lapsPerDay(data).toFixed(1);
  const stops: TourStop[] = [];

  stops.push({
    id: 'overview',
    label: 'Right now',
    caption: `The space station is ${whereWords(now, fmt)}, ${fmt.km(now.altKm)} up: ${heightComparison(now.altKm)}. Its height on this globe is drawn to scale, and it moves as you watch.`,
    focusId: TOUR_FOCUS.station,
    timeMs: nowMs,
  });

  stops.push({
    id: 'speed',
    label: 'How fast',
    caption: `It is moving at ${fmt.speed(now.speedKms)}: ${speedComparison(now.speedKms)}. One lap of the Earth takes ${minutes} minutes, so the crew go round ${laps} times a day.`,
    focusId: TOUR_FOCUS.station,
    timeMs: nowMs,
  });

  const shift = westwardShiftDeg(data);
  const shiftKm = (shift / 360) * 2 * Math.PI * EARTH_RADIUS_KM;
  stops.push({
    id: 'track',
    label: 'The next lap',
    caption: `The bright line is its path for the next lap, the faint one the lap before. The Earth turns underneath while the station goes round, so each lap crosses the equator about ${fmt.km(shiftKm)} further west: ${journeyComparison(shiftKm).text}.`,
    focusId: null,
    timeMs: nowMs,
  });

  const view = viewFromOrbit(now.altKm);
  stops.push({
    id: 'view',
    label: 'What the crew can see',
    caption: `From up there the horizon is about ${fmt.km(view.reachKm)} away in every direction, so the crew see about ${view.percent}% of the Earth at once. The ring on the globe is the edge of their view.`,
    focusId: TOUR_FOCUS.station,
    timeMs: nowMs,
  });

  const change = nextLightChange(orbit, nowMs);
  if (change !== null) {
    const back = nextLightChange(orbit, change + 1000);
    const stretch = back === null ? null : Math.round((back - change) / 60_000);
    const caption = now.sunlit
      ? `The station is in sunlight now. At ${fmt.clock(change)} it crosses into Earth\u2019s shadow${stretch === null ? '' : ` and comes out ${stretch} minutes later`}. That happens on every lap: the edge of night on the globe shows why.`
      : `The station is in Earth\u2019s shadow now. At ${fmt.clock(change)} it comes back into sunlight${stretch === null ? '' : `, for ${stretch} minutes`}. That happens on every lap: the edge of night on the globe shows why.`;
    stops.push({
      id: 'light',
      label: now.sunlit ? 'Into the shadow' : 'Back into sunlight',
      caption,
      focusId: TOUR_FOCUS.station,
      timeMs: change,
    });
  } else {
    stops.push({
      id: 'light',
      label: 'Sunlight all the way round',
      caption:
        'For now the station\u2019s orbit keeps it in sunlight for the whole lap, because its path runs close to the edge of night.',
      focusId: TOUR_FOCUS.station,
      timeMs: nowMs,
    });
  }

  const next = sightings.visible[0]?.visible;
  stops.push({
    id: 'sighting',
    label: `From ${placeName}`,
    caption:
      sightings.level === 'soon'
        ? `The next time you could see it from ${placeName}: ${fmt.when(next!.startMs)}. ${sightings.reason}`
        : sightings.reason,
    focusId: TOUR_FOCUS.place,
    timeMs: next ? next.peakMs : null,
  });

  stops.push({
    id: 'handoff',
    label: 'Over to you',
    caption:
      'Drag the timeline to see where the station will be over the next day, and press Now to come back. Change the place to see when it passes over somewhere else.',
    focusId: null,
    timeMs: nowMs,
  });
  return stops;
}
