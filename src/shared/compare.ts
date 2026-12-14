// Human-scale comparisons: every number on the site gets one from here.
//
// Rules for this file:
//   - pure functions only, unit tested in test/unit/compare.test.ts;
//   - every reference value carries the page it came from;
//   - comparisons are for picturing a number, never for drama. Energy is
//     compared with natural events, not weapons.
import { AU_KM, EARTH_RADIUS_KM, LIGHT_SPEED_KMS, LUNAR_DISTANCE_KM } from './constants.ts';

// --- Reference values ------------------------------------------------------

export interface Landmark {
  id:
    | 'person'
    | 'bus'
    | 'airliner'
    | 'statue-of-liberty'
    | 'football-pitch'
    | 'eiffel-tower'
    | 'empire-state'
    | 'burj-khalifa'
    | 'golden-gate'
    | 'everest'
    | 'manhattan';
  /** With article, for "about the size of …". */
  name: string;
  /** Height or length in metres, whichever people picture. */
  meters: number;
  /** Which dimension `meters` is. */
  dimension: 'tall' | 'long';
  source: string;
}

/** Sorted smallest to largest. */
export const LANDMARKS: readonly Landmark[] = [
  {
    id: 'person',
    name: 'an adult',
    meters: 1.7,
    dimension: 'tall',
    source: 'https://www.ncdrisc.org/height-mean-map.html',
  },
  {
    id: 'bus',
    name: 'a city bus',
    meters: 12,
    dimension: 'long',
    source: 'https://en.wikipedia.org/wiki/Transit_bus',
  },
  {
    id: 'airliner',
    name: 'a Boeing 747',
    meters: 76.3,
    dimension: 'long',
    source: 'https://www.boeing.com/commercial/747-8',
  },
  {
    id: 'statue-of-liberty',
    name: 'the Statue of Liberty',
    meters: 93,
    dimension: 'tall',
    source: 'https://www.nps.gov/stli/learn/historyculture/statue-statistics.htm',
  },
  {
    id: 'football-pitch',
    name: 'a football pitch',
    meters: 105,
    dimension: 'long',
    source: 'https://www.theifab.com/laws/latest/the-field-of-play/',
  },
  {
    id: 'eiffel-tower',
    name: 'the Eiffel Tower',
    meters: 330,
    dimension: 'tall',
    source: 'https://www.toureiffel.paris/en/the-monument/key-figures',
  },
  {
    id: 'empire-state',
    name: 'the Empire State Building',
    meters: 443,
    dimension: 'tall',
    source: 'https://www.esbnyc.com/about/facts-figures',
  },
  {
    id: 'burj-khalifa',
    name: 'the Burj Khalifa',
    meters: 828,
    dimension: 'tall',
    source: 'https://www.burjkhalifa.ae/en/the-tower/facts-figures/',
  },
  {
    id: 'golden-gate',
    name: 'the Golden Gate Bridge',
    meters: 2737,
    dimension: 'long',
    source:
      'https://www.goldengate.org/bridge/history-research/statistics-data/design-construction-stats/',
  },
  {
    id: 'everest',
    name: 'Mount Everest',
    meters: 8849,
    dimension: 'tall',
    source: 'https://www.nationalgeographic.org/article/mount-everest-height/',
  },
  {
    id: 'manhattan',
    name: 'Manhattan',
    meters: 21_600,
    dimension: 'long',
    source: 'https://en.wikipedia.org/wiki/Manhattan',
  },
];

export const REFERENCE = {
  /** Typical long-haul cruise, about Mach 0.85 at altitude. */
  airlinerKmh: { value: 900, source: 'https://www.boeing.com/commercial/787' },
  /** Great-circle distance, New York to London. */
  newYorkLondonKm: {
    value: 5570,
    source: 'https://www.greatcirclemapper.net/en/great-circle-mapper.html?route=JFK-LHR',
  },
  /** Earth's equatorial circumference. */
  earthCircumferenceKm: {
    value: 2 * Math.PI * 6378.137,
    source: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/earthfact.html',
  },
  /** Speed needed to escape Earth's gravity from the surface, km/s. */
  earthEscapeKms: {
    value: 11.186,
    source: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/earthfact.html',
  },
  /** Density JPL's Sentry system assumes for an unknown asteroid, kg/m³. */
  asteroidDensityKgM3: { value: 2600, source: 'https://cneos.jpl.nasa.gov/sentry/intro.html' },
  /** Joules in one megaton of TNT (by definition). */
  joulesPerMegaton: { value: 4.184e15, source: 'https://www.nist.gov/pml/special-publication-811' },
  /** The 2013 Chelyabinsk airburst, megatons of TNT (440 kilotons). */
  chelyabinskMt: { value: 0.44, source: 'https://cneos.jpl.nasa.gov/fireballs/' },
  /** The 1908 Tunguska airburst: published estimates span this range. */
  tunguskaMt: {
    low: 3,
    high: 15,
    source: 'https://science.nasa.gov/solar-system/asteroids/tunguska/',
  },
  /**
   * The Smithsonian: "There are typically 40-50 continuing eruptions, and out
   * of those generally around 20 will be actively erupting on any particular day."
   */
  continuingEruptions: {
    low: 40,
    high: 50,
    activePerDay: 20,
    source: 'https://volcano.si.edu/gvp_currenteruptions.cfm',
  },
  /**
   * Below about this size, NASA says a space rock "will most likely burn up"
   * in the atmosphere "and cause little or no damage".
   */
  burnsUpBelowM: {
    value: 25,
    source: 'https://www.nasa.gov/solar-system/asteroids/asteroid-fast-facts/',
  },
  /**
   * NOAA: "At Kp = 0, the equator ward edge of the auroral oval is
   * approximately 66 degrees" of magnetic latitude.
   */
  auroraEdgeAtKp0Deg: {
    value: 66,
    source: 'https://www.swpc.noaa.gov/content/tips-viewing-aurora',
  },
  /** NOAA: "it moves equatorward about 2 degrees for each level of Kp", to 48 degrees at Kp 9. */
  auroraEdgeStepDeg: { value: 2, source: 'https://www.swpc.noaa.gov/content/tips-viewing-aurora' },
  /**
   * NOAA: from a good viewpoint "a person can see aurora even when it is
   * 1000 km (600 miles) further north".
   */
  auroraSeenFromKm: {
    value: 1000,
    source: 'https://www.swpc.noaa.gov/content/tips-viewing-aurora',
  },
  /**
   * Typical width of the band where aurora appears: "approximately 6° (~660 km)
   * wide". Used only to draw the zone; the chance is worked out from its edge.
   */
  auroraBandWidthDeg: {
    value: 6,
    source: 'https://en.wikipedia.org/wiki/Aurora#Auroral_zone',
  },
  /**
   * How far below the horizon the Sun must be before we call the sky dark
   * enough for aurora: the end of nautical twilight, 12 degrees.
   */
  darkSunAltitudeDeg: {
    value: -12,
    source: 'https://www.timeanddate.com/astronomy/different-types-twilight.html',
  },
  /** NOAA: eruptions leave the Sun "slower than 250 ... to as fast as near 3000 km/s". */
  cmeSpeedKms: {
    low: 250,
    high: 3000,
    source: 'https://www.swpc.noaa.gov/phenomena/coronal-mass-ejections',
  },
  /** NOAA: the fastest "can reach our planet in as little as 15-18 hours". */
  cmeFastestArrivalHours: {
    low: 15,
    high: 18,
    source: 'https://www.swpc.noaa.gov/phenomena/coronal-mass-ejections',
  },
  /** The day of the first Astronomy Picture of the Day (opened and read 2026-12-12). */
  apodFirstDay: {
    value: '1995-06-16',
    source: 'https://science.nasa.gov/image-article/apod-1995-june-16-neutron-star-earth',
  },
  /**
   * The Sun's centre 6 degrees below the horizon: the end of civil twilight,
   * after which the US Naval Observatory says artificial light is normally
   * needed outdoors. The sky is then dark enough to show the space station.
   * (Opened and read 2026-12-12.)
   */
  civilTwilightSunAltitudeDeg: { value: -6, source: 'https://aa.usno.navy.mil/faq/RST_defs' },
  /** NASA: "356 feet (109 meters) end-to-end". (Opened and read 2026-12-12.) */
  issLengthM: {
    value: 109,
    source: 'https://www.nasa.gov/international-space-station/space-station-facts-and-figures/',
  },
  /** NASA: "continuously occupied since November 2000". (Opened and read 2026-12-12.) */
  issOccupiedSince: {
    value: '2000-11',
    source: 'https://www.nasa.gov/international-space-station/space-station-facts-and-figures/',
  },
  /** NASA: "An international crew of seven people live and work" aboard. */
  issCrew: {
    value: 7,
    source: 'https://www.nasa.gov/international-space-station/space-station-facts-and-figures/',
  },
  /** NASA's model notices give arrival times "plus minus 7 hours". */
  cmeArrivalErrorHours: { value: 7, source: 'https://ccmc.gsfc.nasa.gov/scoreboards/cme/earth/' },
} as const;

/**
 * Average distance of the inner planets from the Sun, in units of Earth's
 * distance: 57.9, 108.2, 149.6 and 228.0 million km in NASA's fact sheet.
 * Drawn as rings in the Sun to Earth view, to give the eruptions a scale.
 */
export const ORBITS = {
  rings: [
    { name: 'Mercury', au: 57.9 / 149.6 },
    { name: 'Venus', au: 108.2 / 149.6 },
    { name: 'Earth', au: 1 },
    { name: 'Mars', au: 228.0 / 149.6 },
  ],
  source: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/',
} as const;

/**
 * NOAA's geomagnetic storm scale: G1 at Kp 5 up to G5 at Kp 9. Kp comes in
 * thirds and NOAA files each value under the nearest whole number, except that
 * G5 is Kp 9 exactly ("Kp = 8, including a 9-" is G4).
 */
export const GEOMAGNETIC_SCALE = {
  firstKp: 5,
  names: ['minor', 'moderate', 'strong', 'severe', 'extreme'],
  source: 'https://www.swpc.noaa.gov/noaa-scales-explanation',
} as const;

/**
 * NASA's forecasters sort eruptions by speed (the SCORE scale). Each class
 * runs up to, not including, `belowKms`. They give the S class no word; "slow" is ours.
 */
export const CME_SPEED_CLASSES = {
  classes: [
    { letter: 'S', word: 'slow', belowKms: 500 },
    { letter: 'C', word: 'common', belowKms: 1000 },
    { letter: 'O', word: 'occasional', belowKms: 2000 },
    { letter: 'R', word: 'rare', belowKms: 3000 },
    { letter: 'ER', word: 'extremely rare', belowKms: Infinity },
  ],
  source: 'https://ccmc.gsfc.nasa.gov/DONKI/guide/data-reference/',
} as const;

/**
 * Cities used to say how far the aurora zone reaches ("about level with
 * Winnipeg"), north to south by magnetic latitude. Coordinates as listed in
 * the IANA time zone database.
 */
export const AURORA_CITIES = {
  cities: [
    { name: 'Dawson City', lat: 64.07, lon: -139.42 },
    { name: 'Reykjav\u00edk', lat: 64.15, lon: -21.85 },
    { name: 'Whitehorse', lat: 60.72, lon: -135.05 },
    { name: 'Anchorage', lat: 61.22, lon: -149.9 },
    { name: 'Edmonton', lat: 53.55, lon: -113.47 },
    { name: 'Winnipeg', lat: 49.88, lon: -97.15 },
    { name: 'Oslo', lat: 59.92, lon: 10.75 },
    { name: 'Vancouver', lat: 49.27, lon: -123.12 },
    { name: 'Toronto', lat: 43.65, lon: -79.38 },
    { name: 'Chicago', lat: 41.85, lon: -87.65 },
    { name: 'New York', lat: 40.71, lon: -74.01 },
    { name: 'London', lat: 51.51, lon: -0.13 },
  ],
  source: 'https://data.iana.org/time-zones/tzdb/zone.tab',
} as const;

/** Places whose area people can picture. Sorted smallest to largest. */
export interface AreaLandmark {
  id: 'football-pitch' | 'central-park' | 'manhattan' | 'greater-london' | 'luxembourg' | 'jamaica';
  /** With article, for "about the size of \u2026". */
  name: string;
  km2: number;
  source: string;
}

export const AREA_LANDMARKS: readonly AreaLandmark[] = [
  {
    // 105 m x 68 m, the size used for international matches.
    id: 'football-pitch',
    name: 'a football pitch',
    km2: 0.00714,
    source: 'https://www.theifab.com/laws/latest/the-field-of-play/',
  },
  {
    // 843 acres.
    id: 'central-park',
    name: 'Central Park in New York',
    km2: 3.41,
    source: 'https://www.centralparknyc.org/park-history',
  },
  {
    // Land area, 22.66 square miles.
    id: 'manhattan',
    name: 'Manhattan',
    km2: 58.7,
    source: 'https://en.wikipedia.org/wiki/Manhattan',
  },
  {
    id: 'greater-london',
    name: 'Greater London',
    km2: 1569,
    source: 'https://en.wikipedia.org/wiki/Greater_London',
  },
  {
    id: 'luxembourg',
    name: 'Luxembourg',
    km2: 2586,
    source: 'https://en.wikipedia.org/wiki/Luxembourg',
  },
  {
    id: 'jamaica',
    name: 'Jamaica',
    km2: 10_991,
    source: 'https://en.wikipedia.org/wiki/Jamaica',
  },
];

/** Journeys people can picture, for distances travelled on Earth. Sorted shortest first. */
export interface Journey {
  id: 'london-paris' | 'new-york-los-angeles' | 'new-york-london' | 'around-earth';
  /** Fits after "the distance" or "of the distance": "from London to Paris". */
  name: string;
  km: number;
  source: string;
}

export const JOURNEYS: readonly Journey[] = [
  {
    id: 'london-paris',
    name: 'from London to Paris',
    km: 348,
    source: 'https://www.greatcirclemapper.net/en/great-circle-mapper.html?route=LHR-CDG',
  },
  {
    id: 'new-york-los-angeles',
    name: 'from New York to Los Angeles',
    km: 3983,
    source: 'https://www.greatcirclemapper.net/en/great-circle-mapper.html?route=JFK-LAX',
  },
  {
    id: 'new-york-london',
    name: 'from New York to London',
    km: 5570,
    source: 'https://www.greatcirclemapper.net/en/great-circle-mapper.html?route=JFK-LHR',
  },
  {
    id: 'around-earth',
    name: 'around the Earth',
    km: 2 * Math.PI * 6378.137,
    source: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/earthfact.html',
  },
];

/**
 * The Saffir-Simpson Hurricane Wind Scale: the lowest 1-minute sustained wind,
 * in km/h, for each category. Below the first is a tropical storm, and below
 * `tropicalStormKmh` a tropical depression.
 */
export const STORM_SCALE = {
  tropicalStormKmh: 63,
  categoryMinKmh: [119, 154, 178, 209, 252],
  source: 'https://www.nhc.noaa.gov/aboutsshws.php',
} as const;

// --- Small formatting helpers ----------------------------------------------

/** 1234567 -> "1,234,567" */
const whole = (n: number): string => Math.round(n).toLocaleString('en-US');

/** A count of things: "3", "12", "1,400". Two significant figures above 10. */
function roughCount(n: number): string {
  if (n < 10) return String(Math.round(n));
  const magnitude = 10 ** (Math.floor(Math.log10(n)) - 1);
  return whole(Math.round(n / magnitude) * magnitude);
}

const plural = (n: string, unit: string): string => (n === '1' ? `${n} ${unit}` : `${n} ${unit}s`);

/** A duration in plain words: "40 seconds", "12 minutes", "10 days", "3 years". */
export function plainDuration(seconds: number): string {
  if (seconds < 1) return 'under a second';
  if (seconds < 90) return plural(roughCount(seconds), 'second');
  const minutes = seconds / 60;
  if (minutes < 90) return plural(roughCount(minutes), 'minute');
  const hours = minutes / 60;
  if (hours < 36) return plural(roughCount(hours), 'hour');
  const days = hours / 24;
  if (days < 60) return plural(roughCount(days), 'day');
  if (days < 548) return plural(roughCount(days / 30.44), 'month');
  return plural(roughCount(days / 365.25), 'year');
}

// --- Size ------------------------------------------------------------------

export interface SizeComparison {
  landmark: Landmark;
  /** Object size divided by landmark size. */
  ratio: number;
  /** "about the size of a city bus", "about 3 times as long as a Boeing 747" */
  text: string;
}

/** Compare a size in metres with the landmark nearest to it. */
export function sizeComparison(meters: number): SizeComparison {
  let landmark = LANDMARKS[0]!;
  for (const l of LANDMARKS) {
    if (Math.abs(Math.log(meters / l.meters)) < Math.abs(Math.log(meters / landmark.meters))) {
      landmark = l;
    }
  }
  const ratio = meters / landmark.meters;
  const as = landmark.dimension === 'tall' ? 'as tall as' : 'as long as';
  let text: string;
  if (ratio >= 0.8 && ratio <= 1.25) text = `about the size of ${landmark.name}`;
  else if (ratio > 1.25 && ratio < 1.75) text = `about one and a half times ${as} ${landmark.name}`;
  else if (ratio >= 1.75 && ratio < 2.5) text = `about twice ${as} ${landmark.name}`;
  else if (ratio >= 2.5) text = `about ${roughCount(ratio)} times ${as} ${landmark.name}`;
  else if (ratio >= 0.6) text = `about two-thirds ${as} ${landmark.name}`;
  else if (ratio >= 0.4) text = `about half ${as} ${landmark.name}`;
  else if (ratio >= 0.29) text = `about a third ${as} ${landmark.name}`;
  else text = `about a ${ordinalFraction(ratio)} ${as} ${landmark.name}`;
  return { landmark, ratio, text };
}

/** 0.25 -> "quarter", 0.2 -> "fifth", 0.1 -> "tenth" (smallest we go). */
function ordinalFraction(ratio: number): string {
  const n = Math.min(10, Math.max(4, Math.round(1 / ratio)));
  return ['quarter', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'][n - 4]!;
}

// --- Distance --------------------------------------------------------------

/** How long light takes to cover a distance: "1.3 light-seconds". */
export function lightTime(km: number): { seconds: number; text: string } {
  const seconds = km / LIGHT_SPEED_KMS;
  // Rounded first, so 59.97 seconds is "1.0 light-minutes", not "60 light-seconds".
  const one = (n: number) => (n < 9.95 ? n.toFixed(1) : String(Math.round(n)));
  const text =
    seconds < 59.5 ? `${one(seconds)} light-seconds` : `${one(seconds / 60)} light-minutes`;
  return { seconds, text };
}

/** How long a nonstop airliner would take: "10 days nonstop by airliner". */
export function airlinerTime(km: number): { hours: number; text: string } {
  const hours = km / REFERENCE.airlinerKmh.value;
  return { hours, text: `${plainDuration(hours * 3600)} nonstop by airliner` };
}

/** Distance as laps of the equator: "5.7 times around the Earth". */
export function timesAroundEarth(km: number): { laps: number; text: string } {
  const laps = km / REFERENCE.earthCircumferenceKm.value;
  const n = laps < 10 ? laps.toFixed(1) : roughCount(laps);
  return { laps, text: `${n} times around the Earth` };
}

/** Distance in Earth diameters, for very close passes. */
export function earthDiameters(km: number): number {
  return km / (2 * EARTH_RADIUS_KM);
}

/** Whole Earths laid side by side over a distance, at least one. */
export function earthsInARow(km: number): number {
  return Math.max(1, Math.round(earthDiameters(km)));
}

// --- Speed -----------------------------------------------------------------

/** A familiar trip at this speed: "New York to London in 12 minutes". */
export function tripAtSpeed(kms: number): { seconds: number; text: string } {
  const seconds = REFERENCE.newYorkLondonKm.value / kms;
  return { seconds, text: `New York to London in ${plainDuration(seconds)}` };
}

// --- Energy (hypothetical impacts only) ------------------------------------

/** Speed at the top of the atmosphere if it did hit: Earth's gravity adds to v-infinity. */
export function impactSpeedKms(vInfKms: number): number {
  return Math.hypot(vInfKms, REFERENCE.earthEscapeKms.value);
}

/**
 * Kinetic energy, in megatons of TNT, of a solid sphere of the given
 * diameter at the given speed, using Sentry's assumed density.
 */
export function impactEnergyMt(diameterM: number, speedKms: number): number {
  const volume = (Math.PI / 6) * diameterM ** 3;
  const mass = volume * REFERENCE.asteroidDensityKgM3.value;
  const joules = 0.5 * mass * (speedKms * 1000) ** 2;
  return joules / REFERENCE.joulesPerMegaton.value;
}

/** NASA: rocks under about 25 m most likely burn up and do little or no damage. */
export const likelyBurnsUp = (diameterM: number): boolean =>
  diameterM < REFERENCE.burnsUpBelowM.value;

/** "about 3 megatons of TNT", "about 40 kilotons of TNT" */
export function plainEnergy(megatons: number): string {
  if (megatons < 1) return `about ${plural(roughCount(megatons * 1000), 'kiloton')} of TNT`;
  return `about ${plural(roughCount(megatons), 'megaton')} of TNT`;
}

/** Energy against the 2013 Chelyabinsk airburst, the best-measured recent event. */
export function energyComparison(megatons: number): string {
  const ratio = megatons / REFERENCE.chelyabinskMt.value;
  if (ratio < 0.15) return 'a small fraction of the 2013 Chelyabinsk airburst';
  if (ratio < 0.4) return 'about a quarter of the 2013 Chelyabinsk airburst';
  if (ratio < 0.8) return 'about half of the 2013 Chelyabinsk airburst';
  if (ratio <= 1.5) return 'about the same as the 2013 Chelyabinsk airburst';
  if (megatons >= REFERENCE.tunguskaMt.low && megatons <= REFERENCE.tunguskaMt.high) {
    return 'in the range estimated for the 1908 Tunguska airburst';
  }
  return `about ${roughCount(ratio)} times the 2013 Chelyabinsk airburst`;
}

// --- Earth: areas, journeys, wind and the view from the EPIC camera --------

/** "about half", "about twice", "about 4 times": how `ratio` reads next to one of something. */
function ratioWords(ratio: number): { words: string; whole: boolean } {
  if (ratio >= 0.8 && ratio <= 1.25) return { words: 'about', whole: true };
  if (ratio > 1.25 && ratio < 1.75) return { words: 'about one and a half times', whole: false };
  if (ratio >= 1.75 && ratio < 2.5) return { words: 'about twice', whole: false };
  if (ratio >= 2.5) return { words: `about ${roughCount(ratio)} times`, whole: false };
  if (ratio >= 0.6) return { words: 'about two-thirds', whole: false };
  if (ratio >= 0.4) return { words: 'about half', whole: false };
  if (ratio >= 0.29) return { words: 'about a third', whole: false };
  return { words: `about a ${ordinalFraction(ratio)}`, whole: false };
}

/** The entry whose size is nearest in proportion: 3 is nearer to 2 than to 10. */
function nearest<T>(items: readonly T[], size: (item: T) => number, value: number): T {
  let best = items[0] as T;
  for (const item of items) {
    if (Math.abs(Math.log(value / size(item))) < Math.abs(Math.log(value / size(best)))) {
      best = item;
    }
  }
  return best;
}

export interface AreaComparison {
  landmark: AreaLandmark;
  ratio: number;
  /** "about the size of Luxembourg", "about 3 times the size of Central Park in New York" */
  text: string;
}

/** Compare an area in km\u00b2 with the place nearest to it in size. */
export function areaComparison(km2: number): AreaComparison {
  const landmark = nearest(AREA_LANDMARKS, (l) => l.km2, km2);
  const ratio = km2 / landmark.km2;
  const { words } = ratioWords(ratio);
  return { landmark, ratio, text: `${words} the size of ${landmark.name}` };
}

export interface JourneyComparison {
  journey: Journey;
  ratio: number;
  /** "about the distance from New York to London", "about half of the distance from \u2026" */
  text: string;
}

/** Compare a distance travelled on Earth with a journey people know. */
export function journeyComparison(km: number): JourneyComparison {
  const journey = nearest(JOURNEYS, (j) => j.km, km);
  const ratio = km / journey.km;
  const { words, whole: same } = ratioWords(ratio);
  let text: string;
  if (journey.id !== 'around-earth') {
    text = same ? `about the distance ${journey.name}` : `${words} the distance ${journey.name}`;
  } else if (same) text = 'about once around the Earth';
  else if (ratio > 1) text = `${words} around the Earth`;
  else text = `${words} of the way around the Earth`;
  return { journey, ratio, text };
}

export interface StormClass {
  /** 0 below hurricane strength, otherwise the Saffir-Simpson category 1 to 5. */
  category: 0 | 1 | 2 | 3 | 4 | 5;
  /** "Category 4", "Tropical storm strength", "Below tropical storm strength" */
  label: string;
  /** Wind as a share of the speed at which a hurricane begins. */
  ratio: number;
  /** A sentence fragment for under the number. */
  text: string;
}

/**
 * Where a sustained wind sits on the hurricane wind scale. Storms in other
 * oceans use other names and local scales; this places them on the one most
 * people have heard of, by wind speed alone.
 */
export function stormClass(kmh: number): StormClass {
  const mins = STORM_SCALE.categoryMinKmh;
  const category = mins.filter((min) => kmh >= min).length as StormClass['category'];
  const ratio = kmh / mins[0];
  if (category > 0) {
    const times = ratio < 1.15 ? 'just over' : `about ${ratio.toFixed(1)} times`;
    return {
      category,
      ratio,
      label: `Category ${category}`,
      text: `Category ${category} of 5 on the hurricane wind scale: ${times} the wind speed at which a hurricane begins`,
    };
  }
  const share = `about ${Math.round((ratio * 100) / 5) * 5}% of the wind speed at which a hurricane begins`;
  const label =
    kmh >= STORM_SCALE.tropicalStormKmh
      ? 'Tropical storm strength'
      : 'Below tropical storm strength';
  return { category, ratio, label, text: `${label}: ${share}` };
}

/** A distance in space against the Moon's: "3.6 times as far as the Moon". */
export function timesMoonDistance(km: number): { ratio: number; text: string } {
  const ratio = km / LUNAR_DISTANCE_KM;
  const n = ratio < 10 ? ratio.toFixed(1) : roughCount(ratio);
  return { ratio, text: `${n} times as far as the Moon` };
}

// --- Space weather: eruptions on the Sun and the Kp index -------------------

export interface GeomagneticStorm {
  /** 0 below storm level, otherwise NOAA's G level, 1 to 5. */
  level: 0 | 1 | 2 | 3 | 4 | 5;
  /** "G2", or "" below storm level. */
  code: string;
  /** "moderate", or "" below storm level. */
  name: string;
}

/** Where a Kp value sits on NOAA's geomagnetic storm scale. */
export function geomagneticStorm(kp: number): GeomagneticStorm {
  const nearest = Math.round(kp);
  const level = (
    kp >= 9 ? 5 : nearest < GEOMAGNETIC_SCALE.firstKp ? 0 : Math.min(4, nearest - 4)
  ) as GeomagneticStorm['level'];
  return level === 0
    ? { level, code: '', name: '' }
    : { level, code: `G${level}`, name: GEOMAGNETIC_SCALE.names[level - 1]! };
}

export type CmeSpeedClass = (typeof CME_SPEED_CLASSES.classes)[number];

/** The speed class NASA's forecasters would give an eruption. */
export function cmeSpeedClass(kms: number): CmeSpeedClass {
  return CME_SPEED_CLASSES.classes.find((c) => kms < c.belowKms)!;
}

/**
 * How long the trip from the Sun to Earth takes at a steady speed:
 * "about 2.5 days", "about 17 hours". Real eruptions change speed on the way.
 */
export function sunToEarthTime(kms: number): { hours: number; text: string } {
  const hours = AU_KM / kms / 3600;
  const days = Math.round((hours / 24) * 2) / 2;
  const text =
    hours < 36
      ? `about ${Math.round(hours)} hours`
      : `about ${days} ${days === 1 ? 'day' : 'days'}`;
  return { hours, text };
}

/**
 * How wide a cloud with this half-angle has grown by the time it is as far
 * from the Sun as Earth is: "about 18,000 Earths side by side".
 */
export function cmeWidthAtEarth(halfAngleDeg: number): {
  km: number;
  earths: number;
  text: string;
} {
  // Past 80 degrees a cone stops being a useful picture; the cloud is all around.
  const half = Math.min(80, halfAngleDeg) * (Math.PI / 180);
  const km = 2 * AU_KM * Math.tan(half);
  const earths = km / (2 * EARTH_RADIUS_KM);
  return { km, earths, text: `about ${roughCount(earths)} Earths side by side` };
}

// --- Picture of the day ------------------------------------------------------

export interface ApodSeries {
  /** 1 for 16 June 1995. A handful of early days had no picture, so "about". */
  dayNumber: number;
  /** Whole years since the first one. */
  years: number;
  /** How long looking at every one for a minute would take: "8 days". */
  viewing: string;
  text: string;
}

/** Where a day ("2026-12-12") falls in the daily series that began in 1995. */
export function apodSeries(date: string): ApodSeries {
  const first = REFERENCE.apodFirstDay.value;
  const dayNumber = Math.round((Date.parse(date) - Date.parse(first)) / 86_400_000) + 1;
  let years = Number(date.slice(0, 4)) - Number(first.slice(0, 4));
  if (date.slice(5) < first.slice(5)) years--;
  const span = years >= 1 ? plural(String(years), 'year') : plural(String(dayNumber), 'day');
  const viewing = plainDuration(dayNumber * 60);
  return {
    dayNumber,
    years,
    viewing,
    text: `One a day for ${span}. At one picture a minute, looking through them all would take about ${viewing}`,
  };
}

// --- The space station ---------------------------------------------------------

/**
 * How far over the ground you can see from a height: the distance along the
 * surface from the point below you to your horizon, km. A smooth sphere.
 */
export function horizonKm(altKm: number): number {
  return EARTH_RADIUS_KM * Math.acos(EARTH_RADIUS_KM / (EARTH_RADIUS_KM + Math.max(0, altKm)));
}

/** Share of the whole Earth's surface inside that horizon, 0..1. */
export function shareOfEarthInView(altKm: number): number {
  return (1 - EARTH_RADIUS_KM / (EARTH_RADIUS_KM + Math.max(0, altKm))) / 2;
}

export interface ViewFromOrbit {
  /** Ground distance to the horizon, km. */
  reachKm: number;
  /** Of the whole Earth, 0..1. */
  share: number;
  /** "3" for 3%: one decimal under 10, none above. */
  percent: string;
  /** The reach as a journey: "about half the distance from New York to Los Angeles". */
  reachText: string;
}

/** What the crew can see of the Earth from a height. */
export function viewFromOrbit(altKm: number): ViewFromOrbit {
  const share = shareOfEarthInView(altKm);
  const percent = share * 100;
  const reachKm = horizonKm(altKm);
  return {
    reachKm,
    share,
    percent: percent < 10 ? percent.toFixed(1).replace(/\.0$/, '') : String(Math.round(percent)),
    reachText: journeyComparison(reachKm).text,
  };
}

/** The station's height as a journey: "about the distance from London to Paris, straight up". */
export function heightAsJourney(altKm: number): string {
  return `${journeyComparison(altKm).text}, straight up`;
}

/** How long people have lived aboard without a break, at a moment. */
export function issOccupied(nowMs: number): { years: number; text: string } {
  const [year, month] = REFERENCE.issOccupiedSince.value.split('-').map(Number) as [number, number];
  const now = new Date(nowMs);
  const months = (now.getUTCFullYear() - year) * 12 + (now.getUTCMonth() + 1 - month);
  const years = Math.floor(months / 12);
  return {
    years,
    text: `People have lived aboard without a break since November 2000: ${plural(String(years), 'year')}`,
  };
}
