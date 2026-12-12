// Where the visitor is, for the aurora answer. It starts as a guess from the
// device's time zone, which needs no permission and sends nothing anywhere.
// The visitor can pick a city, tap the globe, or ask the browser for their
// position; the result stays in this browser's storage.
import { distanceKm, formatLatLon, type LatLon } from '../../shared/geo.ts';
import { allPlaces, customPlace, placeForTimeZone, type Place } from '../../shared/places.ts';
import { storage } from '../lib/prefs.ts';

export type PlaceOrigin = 'guess' | 'fallback' | 'chosen' | 'device';

export interface PlaceChoice {
  place: Place;
  /** How we came by it, so the page can say so. */
  origin: PlaceOrigin;
}

const KEY = 'stw.place';
/** Where to start when the device's time zone names no city (it is set to UTC, say). */
const FALLBACK_ZONE = 'Atlantic/Reykjavik';
/** A spot this close to a listed city is named after it: "Near Winnipeg". */
const NEAR_KM = 400;

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const countryName = (code: string | null): string | null => {
  if (!code) return null;
  try {
    return regionNames.of(code) ?? null;
  } catch {
    return null;
  }
};

/** "Chicago, United States" */
export function placeLabel(place: Place): string {
  const country = countryName(place.country);
  return country && country !== place.name ? `${place.name}, ${country}` : place.name;
}

export const deviceZone = (): string | null => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
};

/** The starting guess: the city the device's time zone is named after. */
export function guessedPlace(): PlaceChoice {
  const guess = placeForTimeZone(deviceZone());
  return guess
    ? { place: guess, origin: 'guess' }
    : { place: placeForTimeZone(FALLBACK_ZONE)!, origin: 'fallback' };
}

/** The place saved on this device, or else the guess. */
export function initialPlace(): PlaceChoice {
  try {
    const saved = JSON.parse(storage.read(KEY) ?? 'null') as {
      zone?: unknown;
      lat?: unknown;
      lon?: unknown;
      name?: unknown;
      origin?: unknown;
    } | null;
    if (saved && typeof saved.zone === 'string') {
      const place = placeForTimeZone(saved.zone);
      if (place) return { place, origin: 'chosen' };
    }
    if (
      saved &&
      typeof saved.lat === 'number' &&
      typeof saved.lon === 'number' &&
      typeof saved.name === 'string' &&
      Math.abs(saved.lat) <= 90 &&
      Math.abs(saved.lon) <= 180
    ) {
      return {
        place: customPlace(saved.lat, saved.lon, saved.name.slice(0, 80)),
        origin: saved.origin === 'device' ? 'device' : 'chosen',
      };
    }
  } catch {
    // Unreadable: fall through to the guess.
  }
  return guessedPlace();
}

export function savePlace(choice: PlaceChoice): void {
  const { place, origin } = choice;
  if (origin === 'guess' || origin === 'fallback') storage.write(KEY, 'null');
  else if (place.zone) storage.write(KEY, JSON.stringify({ zone: place.zone }));
  else {
    storage.write(
      KEY,
      JSON.stringify({ lat: place.lat, lon: place.lon, name: place.name, origin }),
    );
  }
}

/** A name for a spot that is not in the list: "Near Winnipeg", or its coordinates. */
export function nameForSpot(spot: LatLon): string {
  let best: Place | null = null;
  let bestKm = NEAR_KM;
  for (const p of allPlaces()) {
    const km = distanceKm(spot, p);
    if (km < bestKm) {
      bestKm = km;
      best = p;
    }
  }
  return best ? `Near ${best.name}` : formatLatLon(spot);
}

const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2019']/g, '')
    .trim()
    .toLowerCase();

/** The listed place a typed name means, or null. */
export function findPlace(text: string): Place | null {
  const wanted = fold(text);
  if (!wanted) return null;
  const places = allPlaces();
  return (
    places.find((p) => fold(placeLabel(p)) === wanted) ??
    places.find((p) => fold(p.name) === wanted) ??
    places.find((p) => fold(placeLabel(p)).startsWith(wanted)) ??
    null
  );
}

/** One <option> per place for the picker's list. */
export function placeOptions(): HTMLOptionElement[] {
  return allPlaces().map((p) => {
    const option = document.createElement('option');
    option.value = placeLabel(p);
    return option;
  });
}
