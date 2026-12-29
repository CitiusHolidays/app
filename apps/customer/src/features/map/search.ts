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

/**
 * What the buttons for these places open, in their order; null: it has none (`offered`). The list is asked once, as the
 * page comes up: until it has answered, and when it fails, no town is known.
 */
export function useSearches(places: readonly (Sought | null)[]): readonly (PlaceToOpen | null)[] {
  const asked = JSON.stringify(places);
  const [found, setFound] = useState<{ asked: string; names: Names } | null>(null);
  useEffect(() => {
    let active = true;
    const all = (JSON.parse(asked) as typeof places).flatMap((sought) => (sought ? searchKeys(sought) : []));
    if (!all.length) return undefined;
    findNames([...new Set(all)])
      .then((names) => (active ? setFound({ asked, names }) : undefined))
      .catch((error: unknown) => logEvent('map.search-town-failed', error));
    return () => {
      active = false;
    };
  }, [asked]);
  const names = found?.asked === asked ? found.names : NO_NAMES;
  return places.map((sought) => (sought?.query.trim() ? offered(aimed(sought, names)) : null));
}
