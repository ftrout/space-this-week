// The guided tour of the Earth page: up to 7 stops built from the open events
// and the latest photo. Pure: anything that depends on the visitor (units,
// time zone) is passed in.
import {
  areaComparison,
  journeyComparison,
  lightTime,
  REFERENCE,
  stormClass,
  timesMoonDistance,
} from './compare.ts';
import {
  agoWords,
  countByCategory,
  daysBetween,
  EARTH_SUPERLATIVE_LABEL,
  eventTitle,
  findEarthSuperlatives,
  firesAreUsOnly,
  magnitudeOf,
} from './earth.ts';
import type { TourStop } from './tour.ts';
import type { EarthEvent, EarthEventsData, EarthPhoto } from './types.ts';

export interface EarthTourFormat {
  /** "2,400 km\u00b2" in the visitor's units. */
  area(km2: number): string;
  /** "232 km/h" in the visitor's units. */
  wind(kmh: number): string;
  /** "2,340 km" in the visitor's units. */
  distance(km: number): string;
  /** "1.38 million km" in the visitor's units. */
  farDistance(km: number): string;
  /** "Dec 3" in the visitor's time zone. */
  day(iso: string): string;
  /** "January 2023" in the visitor's time zone. */
  month(iso: string): string;
}

const strongest = (events: readonly EarthEvent[], category: EarthEvent['category']) =>
  events
    .filter((e) => e.category === category)
    .reduce<EarthEvent | null>(
      (a, e) => (!a || (magnitudeOf(e) ?? -1) > (magnitudeOf(a) ?? -1) ? e : a),
      null,
    );

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function buildEarthTour(
  data: EarthEventsData,
  photo: EarthPhoto | null,
  fmt: EarthTourFormat,
  nowMs: number,
): TourStop[] {
  const { events } = data;
  if (events.length === 0) return [];
  const counts = countByCategory(events);
  const superlatives = findEarthSuperlatives(events);
  const endMs = Date.parse(data.windowEnd);
  const stops: TourStop[] = [];
  const at = (e: EarthEvent): Pick<TourStop, 'focusId' | 'timeMs' | 'view'> => ({
    focusId: e.id,
    timeMs: endMs,
    view: 'globe',
  });
  const n = events.length;

  stops.push({
    id: 'overview',
    label: 'Right now',
    caption:
      `NASA is tracking ${n === 1 ? '1 natural event' : `${n} natural events`} on Earth at the moment. ` +
      'Each marker on the globe is one of them, and the brighter half is where it is daytime right now.',
    focusId: null,
    timeMs: endMs,
    view: 'globe',
  });

  const storm = strongest(events, 'storm');
  if (storm && storm.windKmh !== null) {
    const days = daysBetween(storm.startedAt, Date.parse(storm.updatedAt));
    const travelled =
      storm.travelledKm !== null && storm.travelledKm > 100
        ? ` In ${days} ${days === 1 ? 'day' : 'days'} it has travelled ${fmt.distance(storm.travelledKm)}, ${journeyComparison(storm.travelledKm).text}.`
        : '';
    const scale = stormClass(storm.windKmh);
    stops.push({
      id: 'storm',
      label: superlatives.strongestStorm ? EARTH_SUPERLATIVE_LABEL.strongestStorm : 'Severe storm',
      caption:
        `${storm.title} has winds of ${fmt.wind(storm.windKmh)}` +
        (scale.category > 0
          ? `, which would make it a Category ${scale.category} hurricane.`
          : `, ${scale.label.toLowerCase()}.`) +
        travelled,
      ...at(storm),
    });
  }

  const volcano = events.find((e) => e.category === 'volcano');
  if (volcano) {
    const others = counts.volcano - 1;
    stops.push({
      id: 'volcano',
      label: counts.volcano === 1 ? 'Volcano' : `${counts.volcano} volcanoes`,
      caption:
        `${volcano.name}${volcano.place ? `, in ${volcano.place},` : ''} is the newest volcano on the list, reported on ${fmt.day(volcano.startedAt)}. ` +
        (others > 0
          ? `${others === 1 ? 'One other is' : `${others} others are`} listed too. `
          : '') +
        `The Smithsonian counts ${REFERENCE.continuingEruptions.low} to ${REFERENCE.continuingEruptions.high} eruptions under way around the world at any time.`,
      ...at(volcano),
    });
  }

  const iceberg = strongest(events, 'iceberg');
  if (iceberg && iceberg.areaKm2 !== null) {
    stops.push({
      id: 'iceberg',
      label: superlatives.largestIceberg ? EARTH_SUPERLATIVE_LABEL.largestIceberg : 'Iceberg',
      caption:
        `Iceberg ${iceberg.name} covers ${fmt.area(iceberg.areaKm2)}, ${areaComparison(iceberg.areaKm2).text}. ` +
        `It has been followed since ${fmt.month(iceberg.startedAt)}` +
        (iceberg.travelledKm !== null && iceberg.travelledKm > 100
          ? ` and has drifted ${fmt.distance(iceberg.travelledKm)} in that time.`
          : '.'),
      ...at(iceberg),
    });
  }

  const fire = strongest(events, 'wildfire');
  if (fire && fire.areaKm2 !== null) {
    const planned = events.filter((e) => e.category === 'wildfire' && e.planned).length;
    const onPurpose =
      planned === 0
        ? ''
        : planned === counts.wildfire
          ? counts.wildfire === 1
            ? ' It was lit on purpose, to clear dry brush safely.'
            : ` All ${counts.wildfire} fires listed were lit on purpose, to clear dry brush safely.`
          : ` ${planned} of the ${counts.wildfire} fires listed were lit on purpose, to clear dry brush safely.`;
    stops.push({
      id: 'fire',
      label: superlatives.largestFire ? EARTH_SUPERLATIVE_LABEL.largestFire : 'Fire',
      caption:
        `${capital(eventTitle(fire))}: ${fmt.area(fire.areaKm2)}, ${areaComparison(fire.areaKm2).text}.` +
        onPurpose +
        (firesAreUsOnly(events) ? ' The fire list covers the United States only.' : ''),
      ...at(fire),
    });
  }

  if (photo) {
    stops.push({
      id: 'photo',
      label: 'The real thing',
      caption:
        `This is one photograph, clouds and all. NASA\u2019s EPIC camera took it ${agoWords(photo.takenAt, nowMs)} ` +
        `from ${fmt.farDistance(photo.distanceKm)} away, ${timesMoonDistance(photo.distanceKm).text}. ` +
        `From there the whole sunlit side of Earth fits in one frame, and its light takes ${lightTime(photo.distanceKm).seconds.toFixed(1)} seconds to arrive.`,
      focusId: null,
      timeMs: null,
      view: 'photo',
    });
  }

  // With few kinds of event and no photo, the newest event and the timeline
  // make up the numbers: a tour has at least 4 stops.
  const featured = new Set(stops.map((s) => s.focusId));
  const newest = events
    .filter((e) => !featured.has(e.id))
    .reduce<EarthEvent | null>((a, e) => (!a || e.startedAt > a.startedAt ? e : a), null);
  if (stops.length < 3 && newest) {
    stops.push({
      id: 'newest',
      label: 'Newest on the list',
      caption: `${capital(eventTitle(newest))} is the newest event on the list, reported on ${fmt.day(newest.startedAt)}.`,
      ...at(newest),
    });
  }
  if (stops.length < 3) {
    stops.push({
      id: 'timeline',
      label: 'The last 30 days',
      caption:
        'The timeline under the globe reaches back 30 days. Move it, or press play, to see each event appear when it began and storms and icebergs move along their paths.',
      focusId: null,
      timeMs: Date.parse(data.windowStart),
      view: 'globe',
    });
  }

  stops.push({
    id: 'handoff',
    label: 'Your turn',
    caption:
      'Drag to turn the globe, press play to watch the last 30 days, or pick any event to see its story.' +
      (photo ? ' The switch above the timeline brings the photo back.' : ''),
    focusId: null,
    timeMs: endMs,
    view: 'globe',
  });
  return stops;
}
