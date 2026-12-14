// Where the visitor is, for the aurora answer and the space station's passes. It starts as a guess from the
// device's time zone, which needs no permission and sends nothing anywhere.
// The visitor can pick a city, tap the globe, or ask the browser for their
// position; the result stays in this browser's storage.
import { distanceKm, formatLatLon, type LatLon } from '../../shared/geo.ts';
import { allPlaces, customPlace, placeForTimeZone, type Place } from '../../shared/places.ts';
import { storage } from './prefs.ts';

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

// --- The form ------------------------------------------------------------------

export interface PlaceForm {
  /** Show a choice in the box, with a line saying how we came by it. */
  show(choice: PlaceChoice): void;
}

/**
 * Wire up the place picker (`#place-form` and its parts): typing a city, the
 * "Use my location" button and "Back to the guess". The browser asks for
 * permission only when that button is pressed.
 */
export function bindPlaceForm(o: {
  current: () => PlaceChoice;
  onChoose: (choice: PlaceChoice, from: 'form' | 'device') => void;
  /** The other way to choose on this page: "tap the globe". */
  tapHint: string;
}): PlaceForm {
  const input = document.getElementById('place-input') as HTMLInputElement;
  const note = document.getElementById('place-note')!;
  const locate = document.getElementById('place-locate') as HTMLButtonElement;
  const ORIGIN_NOTE: Record<PlaceOrigin, string> = {
    guess: `Guessed from your device\u2019s time zone. Change it to anywhere: type a city, or ${o.tapHint}. Nothing about where you are leaves this device.`,
    fallback: `We could not tell where you are from your device\u2019s time zone, so this starts in Reykjav\u00edk. Type a city, or ${o.tapHint}.`,
    chosen: 'Your choice is remembered on this device only.',
    device:
      'From your device\u2019s location, rounded to about 10 km and kept on this device only.',
  };

  note.tabIndex = -1;
  document.getElementById('place-options')!.replaceChildren(...placeOptions());
  const choose = (): void => {
    const typed = input.value;
    if (typed.trim() === placeLabel(o.current().place)) return;
    const found = findPlace(typed);
    if (found) o.onChoose({ place: found, origin: 'chosen' }, 'form');
    else {
      note.textContent = `That place is not in the list. Pick one from the suggestions, or ${o.tapHint}.`;
    }
  };
  input.addEventListener('change', choose);
  input.addEventListener('focus', () => input.select());
  document.getElementById('place-form')!.addEventListener('submit', (event) => {
    event.preventDefault();
    choose();
  });
  if (!('geolocation' in navigator)) locate.hidden = true;
  locate.addEventListener('click', () => {
    locate.disabled = true;
    note.textContent = 'Asking your browser where you are\u2026';
    navigator.geolocation.getCurrentPosition(
      (position) => {
        locate.disabled = false;
        const spot: LatLon = { lat: position.coords.latitude, lon: position.coords.longitude };
        o.onChoose(
          { place: customPlace(spot.lat, spot.lon, nameForSpot(spot)), origin: 'device' },
          'device',
        );
      },
      () => {
        locate.disabled = false;
        note.textContent = `Your browser did not share a location. That is fine: type a city instead, or ${o.tapHint}.`;
      },
      { maximumAge: 3_600_000, timeout: 15_000 },
    );
  });

  return {
    show({ place, origin }) {
      input.value = placeLabel(place);
      if (origin === 'chosen' || origin === 'device') {
        const reset = document.createElement('button');
        reset.type = 'button';
        reset.className = 'linklike';
        reset.id = 'place-reset';
        reset.textContent = 'Back to the guess';
        reset.addEventListener('click', () => {
          o.onChoose(guessedPlace(), 'form');
          // The button has gone; focus the note that replaced it, not the page.
          note.focus();
        });
        note.replaceChildren(ORIGIN_NOTE[origin], ' ', reset);
      } else note.replaceChildren(ORIGIN_NOTE[origin]);
    },
  };
}
