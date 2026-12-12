// Places a visitor can stand: one city per time zone, from the IANA time zone
// database. Used to guess a starting place from the device's time zone, and
// as the list to pick another from. Nothing here touches the network.
import type { LatLon } from './geo.ts';
import { PLACE_ALIASES, PLACE_ROWS } from './places-data.ts';

export interface Place extends LatLon {
  /** Time zone id, e.g. "America/Chicago". Null for a spot the visitor chose. */
  zone: string | null;
  /** "Chicago" */
  name: string;
  /** ISO 3166 country code, e.g. "US". Null for a spot the visitor chose. */
  country: string | null;
}

/** Zone ids whose last part does not read as the city's name. */
const NAMES: Record<string, string> = {
  'America/St_Johns': 'St. John\u2019s',
  'America/Sao_Paulo': 'S\u00e3o Paulo',
  'America/Bogota': 'Bogot\u00e1',
  'America/North_Dakota/Center': 'Center, North Dakota',
  'America/North_Dakota/New_Salem': 'New Salem, North Dakota',
  'America/North_Dakota/Beulah': 'Beulah, North Dakota',
  'Antarctica/DumontDUrville': 'Dumont d\u2019Urville Station',
  'Asia/Ho_Chi_Minh': 'Ho Chi Minh City',
  'Atlantic/Reykjavik': 'Reykjav\u00edk',
  'Europe/Zurich': 'Z\u00fcrich',
};

const cityName = (zone: string): string =>
  NAMES[zone] ?? zone.slice(zone.lastIndexOf('/') + 1).replaceAll('_', ' ');

let places: Place[] | null = null;
let byZone: Map<string, Place> | null = null;

/** Every place, sorted by name. Parsed on first use. */
export function allPlaces(): readonly Place[] {
  if (!places) {
    places = PLACE_ROWS.trim()
      .split('\n')
      .map((row) => {
        const [zone, country, lat, lon] = row.split('|') as [string, string, string, string];
        return { zone, name: cityName(zone), country, lat: Number(lat), lon: Number(lon) };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'en'));
  }
  return places;
}

/** The city a time zone is named after, or null if we do not know the zone. */
export function placeForTimeZone(zone: string | null | undefined): Place | null {
  if (!zone) return null;
  if (!byZone) {
    byZone = new Map(allPlaces().map((p) => [p.zone!, p]));
    for (const pair of PLACE_ALIASES.trim().split('\n')) {
      const [alias, target] = pair.split('=') as [string, string];
      const place = byZone.get(target);
      if (place) byZone.set(alias, place);
    }
  }
  return byZone.get(zone) ?? null;
}

/** A spot picked on the globe or reported by the device, rounded so it is not an address. */
export function customPlace(lat: number, lon: number, name: string): Place {
  const round = (n: number): number => Math.round(n * 10) / 10;
  return { zone: null, country: null, name, lat: round(lat), lon: round(lon) };
}
