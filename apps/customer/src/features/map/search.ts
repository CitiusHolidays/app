import { useEffect, useState } from 'react';

import { logEvent } from '@/lib/safe-log';

import { offered, type PlaceToOpen, TOWN_REACH } from './links';
import { keysOf, type Names, townNamed, townOf } from './place';
import { findNames } from './places-list';
import { join, says } from './words';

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

/**
 * What the maps app is asked: the words as they are written. Only where what is written of this very place names its town,
 * and that town is known for certain, does the search start there: one of the trip's, or one outside it whose state or
 * country is written too. A hotel gets its own city, and with it the trip's name for the region that city is in. Nothing is
 * taken from the day, the trip or the last town.
 */
export function aimed(sought: Sought, names: Names): PlaceToOpen {
  const { destination, query, said = [] } = sought;
  const asked = query.trim();
  const [city] = written(said);
  const town = townOf(addressOf(sought), destination, names);
  // "Kyoto Station" says it in its name.
  const at = town ?? (city || asked.includes(',') ? null : townNamed(asked, destination, names));
  const near = at && { lat: at.lat, lng: at.lng, reach: TOWN_REACH };
  if (!city) return { near, query: asked };
  if (!town) return { near, query: join(asked, city) };
  return { near, query: says(asked, town.part) ? asked : join(join(asked, town.part), town.region) };
}

const wordsIn = (text: string) => ` ${text.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join(' ')} `;

const piecesOf = (address: string) => written(address.split(/[,\n]/));

/** What may show that an address leads to one door, the least strict first. */
export const PROOFS = {
  /** A number, or words before the city ("Sardar Patel Marg, New Delhi"). */
  street: (address: string, city: string) => {
    const [first = ''] = piecesOf(address).map((piece) => wordsIn(piece).trim());
    return PROOFS.number(address) || (city !== '' && first !== '' && first !== wordsIn(city).trim());
  },
  number: (address: string) => /\p{Nd}/u.test(address),
  /** 5 or 6 digits, "431 003" too, or the British form ("SW1A 1AA"). */
  postCode: (address: string) => /(?<!\p{Nd})(?:\p{Nd}{5,6}|\p{Nd}{3} \p{Nd}{3})(?!\p{Nd})|\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b/u.test(address),
} as const;
/** Whether an address is good enough to find a hotel by, in a town that is not certain. */
const isEnough: (address: string, city: string) => boolean = PROOFS.street;

/** "Dal Lake Srinagar-190001" says Srinagar; "Agra-Delhi Road" does not say Agra. */
const saysCity = (address: string, city: string) => piecesOf(address).some((piece) => wordsIn(piece.replace(/[\s\p{Nd}-]+$/u, '')).endsWith(wordsIn(city)));

/**
 * What a hotel's button searches for when its town is not certain: its name and its address as the office wrote them, and its
 * city where the address does not say it. It is the way back to the bed, and nothing in it is guessed: no centre, nothing of
 * the trip or day. A name and a city alone are not enough: they lead to a hotel in another state or country.
 */
function inOwnWords({ query, said = [] }: Sought): PlaceToOpen | null {
  const [city = '', address = ''] = said.map((text) => text?.trim() ?? '');
  if (!isEnough(address, city)) return null;
  return { query: written([query, address.replace(/[\s,]*\n\s*/g, ', '), saysCity(address, city) ? '' : city]).join(', ') };
}

/** What the list knows of these places, asked once, as the page comes up; null: it has not answered. When it fails, nothing. */
function useNames(places: readonly (Sought | null)[]): Names | null {
  const asked = JSON.stringify(places);
  const [found, setFound] = useState<{ asked: string; names: Names } | null>(null);
  useEffect(() => {
    let active = true;
    const all = (JSON.parse(asked) as typeof places).flatMap((sought) => (sought ? searchKeys(sought) : []));
    // A plan in letters the list does not have asks for nothing, and is answered too.
    (all.length ? findNames([...new Set(all)]) : Promise.resolve(NO_NAMES))
      .catch((error: unknown) => {
        logEvent('map.search-town-failed', error);
        return NO_NAMES;
      })
      .then((names) => (active ? setFound({ asked, names }) : undefined));
    return () => {
      active = false;
    };
  }, [asked]);
  return found?.asked === asked ? found.names : null;
}

/** What the buttons for these places open, in their order; null: it has none (`offered`), as before the list has answered. */
export function useSearches(places: readonly (Omit<Sought, 'said'> | null)[]): readonly (PlaceToOpen | null)[] {
  const names = useNames(places) ?? NO_NAMES;
  return places.map((sought) => (sought?.query.trim() ? offered(aimed(sought, names)) : null));
}

/** What a hotel's button opens: it alone has one without a certain town, once the list has answered that it knows none. */
export function useHotelSearch(hotel: Sought): PlaceToOpen | null {
  const names = useNames([hotel]);
  return names && hotel.query.trim() ? (offered(aimed(hotel, names)) ?? inOwnWords(hotel)) : null;
}
