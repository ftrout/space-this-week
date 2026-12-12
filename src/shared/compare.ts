// Human-scale comparisons: every number on the site gets one from here.
//
// Rules for this file:
//   - pure functions only, unit tested in test/unit/compare.test.ts;
//   - every reference value carries the page it came from;
//   - comparisons are for picturing a number, never for drama. Energy is
//     compared with natural events, not weapons.
import { EARTH_RADIUS_KM, LIGHT_SPEED_KMS } from './constants.ts';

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
   * Below about this size, NASA says a space rock "will most likely burn up"
   * in the atmosphere "and cause little or no damage".
   */
  burnsUpBelowM: {
    value: 25,
    source: 'https://www.nasa.gov/solar-system/asteroids/asteroid-fast-facts/',
  },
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
  const one = (n: number) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));
  const text =
    seconds < 60 ? `${one(seconds)} light-seconds` : `${one(seconds / 60)} light-minutes`;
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
