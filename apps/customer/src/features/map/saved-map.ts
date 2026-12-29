import { Directory, File, Paths } from 'expo-file-system';

import { logEvent } from '@/lib/safe-log';

import { type Tile, tileName } from './camera';
import { filesGone, forgetSeenMaps, mapsDown, wipeDue, wipeLeft } from './seen-maps';
import { MAP_FONTS } from './style';

export { wipeDue } from './seen-maps';

/**
 * The map of a trip, kept on the phone: a folder with the few files its stops' views are drawn from, read straight from
 * here with no line. The app only reads it, and wipes it. Nothing here fetches one: the maps' own server allows a map to be
 * taken away only when its user asks for it.
 */

/** Latin letters with their marks (Tōkyō, Firá), dashes and quotes. Names on the map are in Latin letters. */
const LETTERS = ['0-255', '256-511', '7680-7935', '8192-8447'];
/**
 * Says that there is a file for all letters there are, in the 256 files a font MapLibre may ask for, those beside `LETTERS`
 * with no letter in them. One it cannot have stops the whole map: it waits for it for good, and nothing is ever drawn. And no
 * style can rule one out, for the tiles have Arabic, Korean and hearts in names they call English.
 */
const ALL_THERE = 'all-there';

const root = () => new Directory(Paths.document, 'saved-map');
const tripFolder = (tripId: string) => new Directory(root(), 'trips', tripId.replace(/[^\w-]/g, '_'));
const lettersFolder = () => new Directory(root(), 'letters');
const fileOf = (folder: Directory, tile: Tile) => new File(folder, `${tileName(tile)}.pbf`);

export interface SavedMap {
  letters: string;
  tiles: string;
}

const lettersOf = () => MAP_FONTS.flatMap((font) => LETTERS.map((range) => new File(lettersFolder(), font, `${range}.pbf`)));

/** Where the trip's map is read from, when every one of `tiles` and every letter is on the phone; else null: a map without its names is not whole. */
export function savedMap(tripId: string, tiles: readonly Tile[]): SavedMap | null {
  try {
    const folder = tripFolder(tripId);
    if (!tiles.length || !folder.exists || !tiles.every((tile) => fileOf(folder, tile).exists) || !lettersOf().every((file) => file.exists) || !new File(lettersFolder(), ALL_THERE).exists) return null;
    const plain = (uri: string) => uri.replace(/\/$/, '');
    return { letters: `${plain(lettersFolder().uri)}/{fontstack}/{range}.pbf`, tiles: `${plain(folder.uri)}/{z}/{x}/{y}.pbf` };
  } catch (error) {
    logEvent('map.saved-read-failed', error);
    return null;
  }
}

/** Deletes the saved maps and the styles made for them; true when all of it has gone. Never throws. */
function deleteFiles(): boolean {
  let gone = true;
  try {
    const folder = root();
    if (folder.exists) folder.delete();
  } catch (error) {
    gone = false;
    logEvent('map.saved-delete-failed', error);
  }
  try {
    // On an iPhone the map library leaves each style it was given here, with the trip's folder in it.
    const styles = new Directory(Paths.document.parentDirectory, 'tmp', 'MLRNStyleJSON');
    if (styles.exists) styles.delete();
  } catch (error) {
    gone = false;
    logEvent('map.style-delete-failed', error);
  }
  return gone;
}

/** Every saved map, for signing out: they say where the traveller goes. So does what MapLibre keeps of the maps it showed. Never throws or waits, so the rest of the sign-out goes on. */
export function deleteSavedMaps() {
  const asked = wipeDue();
  deleteFiles();
  forgetSeenMaps();
  // And once more when the last map has gone, for what it still wrote.
  void mapsDown().then(() => {
    if (deleteFiles()) filesGone(asked);
  });
}

/** As the app starts, before any screen: does what a sign-out before it could not finish. With nothing left, it reads that and no more. */
export function finishWipe() {
  const { files, store } = wipeLeft();
  if (files) deleteSavedMaps();
  else if (store) forgetSeenMaps();
}
