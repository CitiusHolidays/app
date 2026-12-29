import { Platform } from 'react-native';

import { openUrl } from '@/lib/open-url';

import type { Point } from './camera';

/** Where a search starts, and how far round it, in km. */
export interface Near extends Point {
  reach: number;
}

/** What a map button opens: words to search for, and the spot itself when the app knows it; else, where to look. */
export interface PlaceToOpen {
  at?: Point | null;
  near?: Near | null;
  query: string;
}

const spot = ({ lat, lng }: Point) => `${lat.toFixed(5)},${lng.toFixed(5)}`;
/** Kilometres in a degree of latitude. */
const DEGREE = 111;

/** "In iOS 18.4 and later … a new, unified collection of URLs" (Apple, Adopting unified Maps URLs). */
const hasSearchLinks = (version: string) => {
  const [major = 0, minor = 0] = version.split('.').map(Number);
  return major > 18 || (major === 18 && minor >= 4);
};

/**
 * The phone's maps app: with a spot, a pin there with its name; else a search near where the trip is.
 * - Apple, unified Maps URLs, /search: `center` "searches the map starting at a specific center point", `span` is "the size
 *   of the area around the center point". An older iPhone gets the older link, whose `sll` is the same centre.
 * - Android, Google Maps intents: "Adding a latitude and longitude to the intent URI biases the results towards a particular
 *   area", and "you can further bias the search results by specifying a zoom parameter".
 */
export function mapsAppUrl(os: string, { at, near, query }: PlaceToOpen, version = '') {
  const words = encodeURIComponent(query);
  if (os === 'ios') {
    if (at) return `https://maps.apple.com/?ll=${spot(at)}&q=${words}`;
    if (!hasSearchLinks(version)) return `https://maps.apple.com/?q=${words}${near ? `&sll=${spot(near)}` : ''}`;
    const across = near ? ((near.reach * 2) / DEGREE).toFixed(2) : '';
    return `https://maps.apple.com/search?query=${words}${near ? `&center=${spot(near)}&span=${across},${across}` : ''}`;
  }
  // A bracket ends the pin's name.
  if (at) return `geo:${spot(at)}?q=${spot(at)}(${encodeURIComponent(query.replace(/[()]/g, ' ').trim())})`;
  return near ? `geo:${spot(near)}?z=${near.reach > 50 ? 7 : 11}&q=${words}` : `geo:0,0?q=${words}`;
}

/** How far round its town a place may be, in km. */
export const TOWN_REACH = 20;

/**
 * What a map button may open, for every one of them. An iPhone's maps app takes a bare name to any place in the world that
 * has it ("Mehtab Bagh", of Agra, to a street in Lucknow), so there a place whose town is not known for certain has no
 * button. Google's app finds it by its name, as it is written.
 */
export const offered = (place: PlaceToOpen | null, os: string = Platform.OS) => (place && (place.at || place.near || os !== 'ios') ? place : null);

/** The same in the browser, for a phone with no maps app. Google's search link takes no centre, so its words say where. */
export function webMapUrl({ at, query }: PlaceToOpen) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(at ? spot(at) : query)}`;
}

/** Opens a place in the phone's maps app, and in the browser when it has none: the button always leads somewhere. */
export function openPlace(place: PlaceToOpen) {
  openUrl(mapsAppUrl(Platform.OS, place, String(Platform.Version)), webMapUrl(place));
}
