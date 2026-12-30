import { useEffect, useState } from 'react';

import { logEvent } from '@/lib/safe-log';

import { offered, type PlaceToOpen, TOWN_REACH } from './links';
import { endsInTown, type Found, isTownIn, isTownName, keysOf, type Names, townNamed, townOf } from './place';
import { findNames } from './places-list';

const NO_NAMES: Names = new Map();

/** A place the maps app has to look for: a hotel, a stop with no spot of its own, a hospital. */
export interface Sought {
  /** The trip's destination, as the office wrote it: it tells two towns of one name apart, and says nothing else. */
  destination: string;
  /** What to look for: a name, an address. */
  query: string;
  /** What is written of this very place that says which town it is in, the surest first: the hotel's city, its address. */
  said?: readonly (string | null | undefined)[];
}

const written = (texts: readonly (string | null | undefined)[]) => texts.flatMap((text) => (text?.trim() ? [text.trim()] : []));
/** Without the number a post office gives it: "Gulmarg 193403". */
const bare = (part: string) => part.replace(/[\s-]*\d[\d\s-]*$/, '').trim();
/** What may be the town in what is said of the place: the text whole, then its parts from the last ("Lakeside, Pokhara"). */
const partsOf = (text: string) => [...new Set([text, ...text.split(/[,\n]/).reverse()].map(bare).filter(Boolean))];

/** The town in the words of the place itself stands after a comma ("ITC Mughal, Agra"); one in its name may be anywhere ("Trattoria Napoli"). */
const addressOf = ({ query, said = [] }: Sought) => {
  const lines = written(said);
  return lines.length ? lines.flatMap(partsOf) : query.split(',').slice(1).reverse().map(bare).filter(Boolean);
};

export const searchKeys = (sought: Sought) =>
  keysOf({ days: [[...addressOf(sought), sought.query].map((words, index) => ({ key: String(index), map: null, words }))], destination: sought.destination });

/** The town that is written of a place, where that is certain: one of the trip's, or one outside it whose state or country is written too. */
function townFor(sought: Sought, names: Names): { part: string; town: Found } | null {
  const { destination, query, said = [] } = sought;
  const found = townOf(addressOf(sought), destination, names);
  if (found || written(said).length || query.includes(',')) return found;
  // "Kyoto Station" says it in its name.
  const town = townNamed(query.trim(), destination, names);
  return town && { part: town.name, town };
}

const nearTown = ({ lat, lng }: Found) => ({ lat, lng, reach: TOWN_REACH });

/** What the maps app is asked: the words as they are written, from the town that they name for certain. Nothing is taken from the day or the trip. */
export function aimed(sought: Sought, names: Names): PlaceToOpen {
  const found = townFor(sought, names);
  return { near: found && nearTown(found.town), query: sought.query.trim() };
}

const wordsIn = (text: string) => ` ${text.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join(' ')} `;

const piecesOf = (address: string) => written(address.split(/[,\n]/));

/**
 * 5 or 6 digits, "431 003" or "97204-1234", with no more digits beside them as a telephone number has ("98200 00000"): on the
 * same line, and not in a bracket that opens after them. Or the British form, which "C4 5TH" is not.
 */
const POST_CODE = /(?<!\p{Nd}|\p{Nd}{3}(?:[^\S\n]|[()/.-]){1,3}|\+\p{Nd}{1,3}(?:[^\S\n]|[()/.-]){1,3})(?:\p{Nd}{5,6}|\p{Nd}{3} \p{Nd}{3}|\p{Nd}{5}-\p{Nd}{4})(?!\p{Nd}|(?:[^\S\n]|[)/.-]){1,3}\p{Nd}{3})|\b[A-Z]{1,2}\d[A-Z\d]? ?\d(?!ST|ND|RD|TH)[A-Z]{2}\b/u;
const TELEPHONE = /\b(?:call|fax|mob(?:ile)?|ph(?:one)?|tel(?:ephone)?)\b(?:[^\S\n]|[.:])*(?:no\b(?:[^\S\n]|[.:])*)?[+\p{Nd}](?:[\p{Nd}()/.-]|[^\S\n])*/giu;
export const hasPostCode = (address: string) => POST_CODE.test(address.replace(TELEPHONE, ' '));

/** "Dal Lake Srinagar-190001" says Srinagar; "Agra-Delhi Road" does not say Agra. */
const saysPlace = (text: string, place: string) => piecesOf(text).some((piece) => wordsIn(piece.replace(/[\s\p{Nd}-]+$/u, '')).endsWith(wordsIn(place)));

/**
 * Whether an address is written that leads somewhere: more than the city again, and with no city beside it, a postal code or
 * a town that the list knows ("Station Road" alone is in every town, and "Udaipur" alone is no address).
 */
function isAddress(address: string, city: string, names: Names) {
  const pieces = piecesOf(address).filter((piece) => wordsIn(piece).trim() && wordsIn(piece) !== wordsIn(city));
  if (!pieces.length || city || hasPostCode(address)) return pieces.length > 0;
  return (pieces.length > 1 && pieces.some((piece) => isTownName(bare(piece), names))) || endsInTown(bare(address), names);
}

/** What a street, a house or a part of a town ends in, before its number. */
const STREET =
  / (?:airport|ave|avenue|bagh|bazaar|bazar|beach|block|blvd|boulevard|building|bypass|chowk|circle|colony|complex|crescent|cross|drive|enclave|floor|fort|ganj|gardens?|gate|ghat|highway|hills?|house|junction|lake|lane|layout|lines|mall|marg|market|nagar|no|park|phase|place|plaza|plot|rd|road|sector|square|st|stand|station|street|tower|vihar|ward|way) $/;

/**
 * Whether the city and the address leave the town where the list has it: nothing is written but the town (`part`), a state or
 * country it is in, and streets. Whatever else there is may be another state, or short for one ("HP", "Niagara Falls, ON").
 */
const isThere = (texts: readonly string[], { part, town }: { part: string; town: Found }, names: Names) =>
  // "London ON" is near enough to London to be a slip of the pen.
  isTownIn(town, part, names) &&
  texts.flatMap(piecesOf).flatMap((piece) => wordsIn(piece).split(wordsIn(part))).every((text) => {
    const words = wordsIn(text.replace(/[\s\p{Nd}]+$/u, ''));
    return !words.trim() || STREET.test(words) || isTownIn(town, words, names);
  });

/**
 * What a hotel's button searches for: the office's own words and nothing else, its name, its address as written, and its city
 * where the address does not say it. Null: it has no address, and a name and a town alone may lead to another town. Android
 * starts at a town that is certain, but not where the address has a postal code, by which Google finds it wherever it is.
 */
function hotelPlace(hotel: Sought, names: Names): PlaceToOpen | null {
  const [city = '', address = ''] = (hotel.said ?? []).map((text) => text?.trim() ?? '');
  if (!hotel.query.trim() || !isAddress(address, city, names)) return null;
  const found = hasPostCode(address) ? null : townFor(hotel, names);
  return { near: found && isThere([city, address], found, names) ? nearTown(found.town) : null, query: written([hotel.query, address.replace(/[\s,]*\n\s*/g, ', '), saysPlace(address, city) ? '' : city]).join(', ') };
}

/** What the list says to `answer` of what is `asked`, once, as the page comes up; null: it has not answered. */
function useAnswer<T>(asked: string, answer: (asked: string) => Promise<T>): T | null {
  const [given, setGiven] = useState<{ asked: string; answer: T } | null>(null);
  useEffect(() => {
    let active = true;
    void answer(asked).then((found) => (active ? setGiven({ answer: found, asked }) : undefined));
    return () => {
      active = false;
    };
  }, [answer, asked]);
  return given?.asked === asked ? given.answer : null;
}

/** What the list knows of these places; when it fails, nothing. A plan in letters the list does not have asks for nothing. */
async function namesFor(places: readonly (Sought | null)[]): Promise<Names> {
  const keys = new Set(places.flatMap((sought) => (sought ? searchKeys(sought) : [])));
  try {
    return keys.size ? await findNames([...keys]) : NO_NAMES;
  } catch (error) {
    logEvent('map.search-town-failed', error);
    return NO_NAMES;
  }
}

const answerPlaces = async (asked: string) => {
  const places = JSON.parse(asked) as readonly (Sought | null)[];
  const names = await namesFor(places);
  return places.map((sought) => (sought?.query.trim() ? offered(aimed(sought, names)) : null));
};

const answerHotel = async (asked: string) => {
  const hotel = JSON.parse(asked) as Sought;
  return hotelPlace(hotel, await namesFor([hotel]));
};

/** What the buttons for these places open, in their order; null: it has none (`offered`), as before the list has answered. */
export function useSearches(places: readonly (Omit<Sought, 'said'> | null)[]): readonly (PlaceToOpen | null)[] {
  return useAnswer(JSON.stringify(places), answerPlaces) ?? places.map(() => null);
}

/** What a hotel's button opens (`hotelPlace`), once the list has answered: with an address it needs no certain town. */
export const useHotelSearch = (hotel: Sought): PlaceToOpen | null => useAnswer(JSON.stringify(hotel), answerHotel);
