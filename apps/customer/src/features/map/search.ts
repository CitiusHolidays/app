import { logEvent } from '@/lib/safe-log';

import { openPlace, type PlaceToOpen } from './links';
import { keysOf, type Names, townOf } from './place';
import { findNames } from './places-list';
import { plainName } from './words';

/** A place the maps app has to look for: a hotel, a stop with no spot of its own, a hospital. */
export interface Sought {
  /** The trip's destination, as the office wrote it: it tells two towns of one name apart, and says nothing else. */
  destination: string;
  /** What to look for: a name, an address. */
  query: string;
  /** What is written of this very place that says which town it is in, the surest first: the hotel's city, its address. */
  said?: readonly (string | null | undefined)[];
}

/** A tap opens the maps app within this, with what is known by then. */
const PATIENCE = 1000;
/** How far round its town a place may be, in km. */
const TOWN_REACH = 20;

const written = (texts: readonly (string | null | undefined)[]) => texts.flatMap((text) => (text?.trim() ? [text.trim()] : []));
/** What may be the town in what is said of the place: the text whole, then its parts from the last ("Lakeside, Pokhara"). */
const partsOf = (text: string) => [...new Set([text, ...text.split(/[,\n]/).reverse()].map((part) => part.trim()).filter(Boolean))];
const words = (text: string) => text.split(/\s+/);
/** Before a town these make it the name of a hotel, which may stand anywhere ("Hotel Shimla"). */
const ANY_HOUSE = /^(?:the|hotel|restaurant|cafe|new|old|little|via|from)$/i;
/**
 * The town in the words of the place itself: after a comma ("ITC Mughal, Agra"), at the end of its name ("Novotel Kyoto"),
 * or at the head of a station's ("Kyoto Station").
 */
function townsIn(query: string) {
  const [name = '', ...rest] = query.split(',').map((part) => part.trim());
  const all = words(name);
  const ends = [2, 1].flatMap((count) => (all.length > count && !ANY_HOUSE.test(all.at(-count - 1)!) ? [all.slice(-count).join(' ')] : []));
  const station = /^(.+?) (?:central |international |railway )*(?:station|airport)$/i.exec(name)?.[1];
  return { after: rest.reverse().filter(Boolean), within: station ? [station] : ends };
}

export const searchKeys = ({ destination, query, said = [] }: Sought) => {
  const { after, within } = townsIn(query);
  const lines = [...written(said).flatMap(partsOf), ...after, ...within].map((text, index) => ({ key: String(index), map: null, words: text }));
  return keysOf({ days: [lines], destination });
};

/** Whether `text` says `part` already, in any script. */
function says(text: string, part: string) {
  const plain = plainName(part);
  return plain ? plainName(text).includes(plain) : text.normalize('NFC').toLowerCase().includes(part.normalize('NFC').toLowerCase());
}
const join = (text: string, part: string) => (part && !says(text, part) ? `${text}, ${part}` : text);

/**
 * What the maps app is asked: the words as they are written. Only where what is written of this very place names its town,
 * and that town is known for certain, in the trip or out of it, does the search start there; a name that does not hold its
 * town then gets it, with its region. A town that is not certain is added as it was given, and the search starts nowhere.
 * Nothing is taken from the day, the trip or the last town.
 */
export function aimed({ destination, query, said = [] }: Sought, names: Names): PlaceToOpen {
  const asked = query.trim();
  const [whole = ''] = destination.split(':');
  const find = (parts: readonly string[]) => {
    for (const part of parts) {
      const town = townOf(part, destination, names);
      if (town) return { part, town };
    }
    return null;
  };
  // As the office calls it: "Kashmir", not "Jammu and Kashmir".
  const called = (region: string) => (region && plainName(region).includes(plainName(whole)) ? whole.trim() : region);
  const near = ({ lat, lng }: { lat: number; lng: number }) => ({ lat, lng, reach: TOWN_REACH });
  const [city] = written(said);
  if (city) {
    const found = find(partsOf(city));
    if (!found) return { near: null, query: join(asked, city) };
    return { near: near(found.town), query: says(asked, found.part) ? asked : join(join(asked, found.part), called(found.town.region ?? '')) };
  }
  const { after, within } = townsIn(asked);
  // In its name alone, a town is meant only when it is one of the trip's.
  const inName = after.length ? null : find(within);
  const found = after.length ? find(after) : inName && inName.town.region !== null ? inName : null;
  return { near: found && near(found.town), query: asked };
}

/** What the maps app is being opened for: a second tap on the same button is of the same finger. */
let opening: string | null = null;
const SAME_FINGER = 800;

/** Looks for a place in the phone's maps app, where the trip is. Every search in the app goes this way. */
export async function openSearch(sought: Sought) {
  if (opening === sought.query) return;
  opening = sought.query;
  const late = new Promise<null>((resolve) => {
    setTimeout(() => resolve(null), PATIENCE);
  });
  const found = await Promise.race([
    findNames(searchKeys(sought)).catch((error: unknown) => {
      logEvent('map.search-town-failed', error);
      return null;
    }),
    late,
  ]);
  openPlace(aimed(sought, found ?? new Map()));
  setTimeout(() => {
    if (opening === sought.query) opening = null;
  }, SAME_FINGER);
}
