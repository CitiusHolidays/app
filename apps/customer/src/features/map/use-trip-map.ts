import type { TripSummary } from '@citius/backend/customer';
import { useNetworkState } from 'expo-network';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useWindowDimensions } from 'react-native';

import type { PlanStep } from '@/features/plan/day-plan';
import { useCachedAnswer } from '@/features/data/use-cached-query';
import { useCustomerSession } from '@/features/session/session';
import { useStoredValue } from '@/lib/app-store';
import { useOnline, wasOnline } from '@/lib/network';
import { logEvent } from '@/lib/safe-log';
import { MAP_PLACES_KEY, TRIPS_KEY } from '@/lib/store-keys';

import { keysOf, type Placed, type TripToPlace } from './place';
import { findNames, PLACES_VERSION } from './places-list';
import { lastMap, type SavedMap, savedMap } from './saved-map';
import { type Tile, tileName } from './camera';
import { RULES } from './rules';
import { askedOf, NO_PLACES, placesOf, squaresOfTrip, tilesOfTrip, townsOf, type TripPlaces, tripToPlace } from './trip-map';
import { tellTrips, type TripPiece, useTripPiece } from './trip-piece';

/** The places found for a plan, kept with the trip (and deleted with it on sign-out). */
interface Kept {
  asked: string;
  places: TripPlaces;
}
/** Not looked up yet. */
const NOTHING = { known: false, places: NO_PLACES };
const NO_TRIPS: Readonly<Record<string, Kept>> = {};
/** Trips whose places are kept, the last looked up first: they are read as the app starts, so that a page knows from its first frame whether it has a map. */
const MOST_TRIPS = 3;

/** The page is drawn and still before the map asks for anything. */
const AFTER_PAGE = 350;
/** `hotels`: `hotelLines`. */
export type TripMapTrip = Pick<TripSummary, 'destination' | 'tripId'> & { hotels: string };

export interface TripMap {
  /** There is no line, and the phone may not have the whole of it: whether a place can be seen is looked at after each move. */
  check: boolean;
  /** The phone's own copy to draw from; null: from the network (and what the map keeps of that itself). */
  from: SavedMap | null;
  /** Where the phone's own copy is, when it holds all of these files. */
  keptAt: (tiles: readonly Tile[]) => SavedMap | null;
  /** The places and towns have been looked up. */
  known: boolean;
  online: boolean;
  /** Which line it is ("WIFI", "CELLULAR"), where the phone says: when another takes over, what was being fetched is lost. */
  line?: string;
  /** Its copy on the phone: whether it is there, or can be fetched. */
  piece: TripPiece;
  places: TripPlaces;
  /** There is something to draw it from: the network, or a whole copy on the phone. */
  ready: boolean;
  /** Draws from the copy on the phone from now on, if the whole of it is there: for a page whose map from the network is blank. */
  takeCopy: () => void;
  /** All its towns, for a day or a stop that has no place of its own. */
  whole: readonly Placed[];
}

/** What is being looked up now: a page over another asks for the same, and has the same answer. */
const looking = new Map<string, ReturnType<typeof findNames>>();
function lookUp(what: string, lines: TripToPlace) {
  const under = looking.get(what);
  if (under) return under;
  const names = findNames(keysOf(lines)).finally(() => looking.delete(what));
  looking.set(what, names);
  return names;
}

/** The places of the trip's stops, with the map in this build or without: kept from last time, else looked up once the page stands, or after `wait`. */
export function useTripPlaces(trip: TripMapTrip, steps: readonly PlanStep[], wait = AFTER_PAGE): Pick<Kept, 'places'> & { known: boolean } {
  const [all, keep, loaded] = useStoredValue<Readonly<Record<string, Kept>>>(MAP_PLACES_KEY, NO_TRIPS);
  const { tripId } = trip;
  const kept = all[tripId];
  const { destination, hotels } = trip;
  const lines = useMemo(() => tripToPlace(steps, destination, hotels), [destination, hotels, steps]);
  const asked = useMemo(() => askedOf(lines, `${PLACES_VERSION} ${RULES}`), [lines]);
  const current = kept?.asked === asked;
  const wanted = loaded && !current && lines.days.length > 0;
  useEffect(() => {
    if (!wanted) return;
    let active = true;
    const timer = setTimeout(() => {
      lookUp(`${tripId} ${asked}`, lines)
        .then((names) => {
          if (!active) return undefined;
          const found = { asked, places: placesOf(lines, steps, names) };
          return keep((now) => (now[tripId]?.asked === asked ? now : Object.fromEntries([[tripId, found], ...Object.entries(now).filter(([id]) => id !== tripId)].slice(0, MOST_TRIPS))));
        })
        .catch((error: unknown) => logEvent('map.places-failed', error));
    }, wait);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [asked, keep, lines, steps, tripId, wait, wanted]);
  // A plan that changed keeps no old pin.
  return useMemo(() => (current && kept ? { known: true, places: kept.places } : NOTHING), [current, kept]);
}

/** What the maps are drawn from. `partly`: a copy made for the plan as it was, which may not have every stop. */
interface Source {
  from: SavedMap | null;
  partly: boolean;
}
const NETWORK: Source = { from: null, partly: false };

/** The phone's copy when it has all of `tiles`; with no line, whatever it has. */
function sourceOf(tripId: string, tiles: readonly Tile[], online: boolean): Source {
  const whole = savedMap(tripId, tiles);
  if (whole || online || !tiles.length) return { from: whole, partly: false };
  const last = lastMap(tripId);
  return { from: last, partly: last !== null };
}

/** Reads the phone's copy of a trip: another function once it has come, so that who was told there is none asks again. */
const readerOf = (tripId: string, _saved: boolean) => (some: readonly Tile[]) => savedMap(tripId, some);

/** For a build with the map in it (`MAP_BUILT`): where the trip's stops are, and what is known of its map. */
export function useTripMap(trip: TripMapTrip, steps: readonly PlanStep[]): TripMap {
  const { tripId } = trip;
  const { height, width } = useWindowDimensions();
  const network = useNetworkState();
  const told = useOnline();
  const online = network.isConnected === undefined ? wasOnline() : told;
  const line = network.type === undefined || network.type === 'UNKNOWN' ? undefined : String(network.type);
  const { known, places } = useTripPlaces(trip, steps);
  // The same list on every phone; this one draws from its part of it.
  const squares = useMemo(() => squaresOfTrip(steps, places), [places, steps]);
  const tiles = useMemo(() => {
    const kept = new Set(squares);
    return tilesOfTrip(steps, places, { height, width }, width).filter((tile) => kept.has(tileName(tile)));
  }, [height, places, squares, steps, width]);
  const over = steps.every((step) => step.state === 'done');
  const { live } = useCustomerSession();
  const trips = useCachedAnswer<TripSummary[]>(TRIPS_KEY, undefined, false).data;
  useEffect(() => {
    if (trips) tellTrips(trips);
  }, [trips]);
  const piece = useTripPiece(tripId, squares, live && online && !over);
  // Chosen as the page opens: a map that is up goes on drawing from where it does when a copy comes, and the clock, which
  // makes the steps anew each minute, makes neither the files nor the map anew. Only when the line goes is a map from the
  // network changed for the copy, once: the days not seen yet could not come from anywhere else.
  const files = `${tripId} ${tiles.map(tileName).join()}`;
  const [source, setSource] = useState(() => ({ files, line: online, ...sourceOf(tripId, tiles, online) }));
  if (source.files !== files || (source.from === null && source.line !== online)) setSource({ files, line: online, ...(source.files !== files || !online ? sourceOf(tripId, tiles, online) : NETWORK) });
  const { from, partly } = source;
  const whole = useMemo(() => townsOf(steps, places), [places, steps]);
  const keptAt = useMemo(() => readerOf(tripId, piece.state === 'saved'), [piece.state, tripId]);
  const takeCopy = useCallback(() => {
    const copy = savedMap(tripId, tiles);
    if (copy) setSource((now) => ({ ...now, from: copy, partly: false }));
  }, [tiles, tripId]);
  const check = !online && (from === null || partly);
  const ready = online || from !== null;
  return useMemo(() => ({ check, from, keptAt, known, line, online, piece, places, ready, takeCopy, whole }), [check, from, keptAt, known, line, online, piece, places, ready, takeCopy, whole]);
}
