import type { TripSummary } from '@citius/backend/customer';

import { fitWords } from '@/components/trip/fit-words';

import { lineWidth } from './name-width';
import { nextNameSize } from './sizes';

/**
 * The place a destination opens with, in its own letters, or null when that is not known. Staff
 * write a destination as they like, so only two things say it: a colon after it ("Japan: Tokyo and
 * Kyoto"; with a number in it that is a group or a day, "Group 2: Bali"), or the trip's photo, whose file is named after the place it shows (`bali.webp` for
 * "Bali, Indonesia").
 */
export function placeOf({ cover, destination }: Pick<TripSummary, 'cover' | 'destination'>) {
  const [beforeColon, ...rest] = destination.split(':');
  if (rest.length > 0 && beforeColon!.trim() && !/\p{N}/u.test(beforeColon!)) return beforeColon!.trim();
  const photoOf = /([a-z-]+)\.\w+$/i.exec(cover?.path ?? '')?.[1]?.split('-').filter(Boolean);
  if (!photoOf) return null;
  const opening = new RegExp(`^\\s*(${photoOf.join('[\\s-]+')})(?![\\p{L}\\p{M}\\p{N}])`, 'iu').exec(destination);
  return opening?.[1] ?? null;
}

/**
 * The next trip's name in the small room under its window, and its size: the whole of it if that
 * fits, else the place alone, else as many whole words as fit and dots. Where not even one word
 * fits with its dots, the phone cuts it. Its window's label always says the whole name.
 */
export function nextName(trip: Pick<TripSummary, 'cover' | 'destination'>, room: number, scale: number) {
  const sized = (name: string) => ({ name, size: nextNameSize(name, room, scale) });
  const fits = ({ name, size }: { name: string; size: number }) => lineWidth(name) * size * scale <= room;
  const whole = sized(trip.destination);
  if (fits(whole)) return whole;
  const place = sized(placeOf(trip) ?? trip.destination);
  if (fits(place)) return place;
  const cut = { name: fitWords(place.name, 1, room / (place.size * scale)), size: place.size };
  return fits(cut) ? cut : place;
}
