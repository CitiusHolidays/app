import type { TripSummary } from '@citius/backend/customer';
import { useNetworkState } from 'expo-network';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useWindowDimensions } from 'react-native';

import type { PlanStep } from '@/features/plan/day-plan';
import { useStoredValue } from '@/lib/app-store';
import { useOnline, wasOnline } from '@/lib/network';
import { logEvent } from '@/lib/safe-log';
import { MAP_PLACES_KEY } from '@/lib/store-keys';

import { keysOf, placeTrip } from './place';
import { findNames, PLACES_VERSION } from './places-list';
import { type SavedMap, savedMap } from './saved-map';
import { type Tile, tileName } from './camera';
import { RULES } from './rules';
import { askedOf, NO_PLACES, tilesOfTrip, type TripPlaces, tripToPlace } from './trip-map';

/** The places found for a plan, kept with the trip (and deleted with it on sign-out). */
interface Kept {
  asked: string;
  places: TripPlaces;
}
const NO_TRIPS: Readonly<Record<string, Kept>> = {};
/** Trips whose places are kept, the last looked up first: they are read as the app starts, so that a page knows from its first frame whether it has a map. */
const MOST_TRIPS = 3;

/** The page is drawn and still before the map asks for anything. */
const AFTER_PAGE = 350;
export type TripMapTrip = Pick<TripSummary, 'destination' | 'tripId'>;

export interface TripMap {
  /** Another map would be drawn from the network, and there is no line: whether a place can be seen is looked at after each move. */
  check: boolean;
  destination: string;
  /** The phone's own copy to draw from; null: from the network (and what the map keeps of that itself). */
  from: SavedMap | null;
  /** Where the phone's own copy is, when it holds all of these files. */
  keptAt: (tiles: readonly Tile[]) => SavedMap | null;
  online: boolean;
  places: TripPlaces;
  /** There is something to draw it from: the network, or a whole copy on the phone. */
  ready: boolean;
}

/** The places of the trip's stops: kept from last time, else looked up once the page stands. */
function useTripPlaces(trip: TripMapTrip, steps: readonly PlanStep[]): TripPlaces {
  const [all, keep, loaded] = useStoredValue<Readonly<Record<string, Kept>>>(MAP_PLACES_KEY, NO_TRIPS);
  const { tripId } = trip;
  const kept = all[tripId];
  const destination = trip.destination;
  const lines = useMemo(() => tripToPlace(steps, destination), [destination, steps]);
  const asked = useMemo(() => askedOf(lines, `${PLACES_VERSION} ${RULES}`), [lines]);
  const current = kept?.asked === asked;
  const wanted = loaded && !current;
  useEffect(() => {
    if (!wanted) return;
    let active = true;
    const timer = setTimeout(() => {
      findNames(keysOf(lines))
        .then((names) => {
          const pins = placeTrip(lines, names);
          if (!active) return undefined;
          const found = { asked, places: Object.fromEntries(pins) };
          return keep((now) => Object.fromEntries([[tripId, found], ...Object.entries(now).filter(([id]) => id !== tripId)].slice(0, MOST_TRIPS)));
        })
        .catch((error: unknown) => logEvent('map.places-failed', error));
    }, AFTER_PAGE);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [asked, keep, lines, tripId, wanted]);
  // A plan that changed keeps no old pin.
  return current && kept ? kept.places : NO_PLACES;
}

/** For a build with the map in it (`MAP_BUILT`): where the trip's stops are, and what is known of its map. */
export function useTripMap(trip: TripMapTrip, steps: readonly PlanStep[]): TripMap {
  const { destination, tripId } = trip;
  const { height, width } = useWindowDimensions();
  const network = useNetworkState();
  const told = useOnline();
  const online = network.isConnected === undefined ? wasOnline() : told;
  const places = useTripPlaces(trip, steps);
  const tiles = useMemo(() => tilesOfTrip(steps, places, { height, width }, width), [height, places, steps, width]);
  // Chosen once for these files, as the page opens: a map that is up goes on drawing from where it does when a copy
  // comes, and the clock, which makes the steps anew each minute, makes neither the files nor the map anew.
  const files = `${tripId} ${tiles.map(tileName).join()}`;
  const [source, setSource] = useState(() => ({ files, from: savedMap(tripId, tiles) }));
  if (source.files !== files) setSource({ files, from: savedMap(tripId, tiles) });
  const { from } = source;
  const keptAt = useCallback((some: readonly Tile[]) => savedMap(tripId, some), [tripId]);
  const check = !online && from === null;
  const ready = online || from !== null;
  return useMemo(() => ({ check, destination, from, keptAt, online, places, ready }), [check, destination, from, keptAt, online, places, ready]);
}
