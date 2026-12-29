import type { TripPiece } from './trip-piece';

/** Whether there is a word of the map's copy on the map. Without a line, a button could only fail. */
export const pieceShows = ({ state }: Pick<TripPiece, 'state'>, online: boolean) => state === 'saved' || state === 'saving' || (online && state !== 'none');

/** Megabytes as a phone's own settings write them: "0.9", "6.6", "12". */
export function inMegabytes(bytes: number) {
  const size = Math.max(0.1, bytes / 1_000_000);
  return size < 9.95 ? size.toFixed(1) : String(Math.round(size));
}
