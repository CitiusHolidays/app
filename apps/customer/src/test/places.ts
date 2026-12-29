import type { Found, Names } from '@/features/map/place';
import { placeKey, plainName } from '@/features/map/words';

type Place = Pick<Found, 'area' | 'country' | 'kind' | 'lat' | 'lng' | 'name'>;

/** A list of places with no more than these, each known the world over. */
export function namesOf(places: readonly Place[]): Names {
  return new Map(places.map((place, id) => [placeKey(place.name), [{ ...place, id, plain: plainName(place.name), rank: 90, short: null, sorts: 0, sure: true }]]));
}
export const KASHMIR: Place = { area: '12', country: 'IN', kind: 'area', lat: 33.9, lng: 74.9, name: 'Kashmir' };
export const KYOTO: Place = { area: '22', country: 'JP', kind: 'town', lat: 35.0116, lng: 135.7681, name: 'Kyoto' };
export const SRINAGAR: Place = { area: '12', country: 'IN', kind: 'town', lat: 34.0911, lng: 74.8061, name: 'Srinagar' };
