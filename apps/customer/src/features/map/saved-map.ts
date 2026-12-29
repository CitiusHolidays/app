import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';

import { logEvent } from '@/lib/safe-log';

import { type Tile, tileName } from './camera';
import { makePace, type Pace, readPiece, unzipAll, unzipSquare } from './piece-file';
import { filesGone, forgetSeenMaps, mapsDown, wipeDue, wipeLeft } from './seen-maps';
import { MAP_FONTS } from './style';

export { wipeDue } from './seen-maps';

/**
 * The map of a trip, kept on the phone: a folder with the few files its stops' views are drawn from, read straight from
 * here with no line. They come in one file from our own server (`trip-piece.ts`), never from the maps' own: that allows a
 * map to be taken away only when its user asks for it. The letters are in the app itself.
 */

/** Latin letters with their marks (Tōkyō, Firá), dashes and quotes. Names on the map are in Latin letters. */
const LETTERS = ['0-255', '256-511', '7680-7935', '8192-8447'];
/** Every file of letters MapLibre may ask for. */
const ALL_LETTERS = Array.from({ length: 256 }, (_, index) => `${index * 256}-${index * 256 + 255}`);
/**
 * Says that there is a file for all letters there are, in the 256 files a font MapLibre may ask for, those beside `LETTERS`
 * with no letter in them. One it cannot have stops the whole map: it waits for it for good, and nothing is ever drawn. And no
 * style can rule one out, for the tiles have Arabic, Korean and hearts in names they call English.
 */
const ALL_THERE = 'all-there';
/** How many small files are written at once. */
const AT_A_TIME = 32;
/** Trips kept at once; the one saved longest ago goes first, but never one that is under way. */
const MOST_TRIPS = 3;
/** In each piece's folder, written when the last square is: without it the folder is half made, and counts for nothing. */
const WHOLE = 'whole.json';
/** In the folder of a piece that came with heights, once all of them are written. */
const HILLY = 'hilly';
/** In the folder of a piece whose plan was gone back to: when that was. */
const CHOSEN = 'chosen';

const root = () => new Directory(Paths.document, 'saved-map');
const tripsFolder = () => new Directory(root(), 'trips');
/** Each piece that comes has a folder of its own in here, named by when it came: a map that is up goes on drawing from the last. */
const folderName = (tripId: string) => tripId.replace(/[^\w-]/g, '_');
const tripFolder = (tripId: string) => new Directory(tripsFolder(), folderName(tripId));
const lettersFolder = () => new Directory(root(), 'letters');
const fileOf = (folder: Directory, name: string) => new File(folder, `${name}.pbf`);
const heightOf = (folder: Directory, name: string) => new File(folder, `${name}.png`);

export interface SavedMap {
  /** The heights its hills are drawn from; none: the piece came without, and is flat. */
  hills?: string;
  letters: string;
  tiles: string;
}

/** What a piece is of: the squares asked for, by a short name, and the map of the world they were cut from. */
export interface PieceName {
  squares: string;
  version: string;
}

const lettersOf = () => MAP_FONTS.flatMap((font) => LETTERS.map((range) => new File(lettersFolder(), font, `${range}.pbf`)));

const foldersIn = (folder: Directory) => (folder.exists ? folder.list().filter((entry): entry is Directory => entry instanceof Directory) : []);
/** When a piece came, or its plan was last gone back to. */
function timeOf(piece: Directory) {
  const chosen = new File(piece, CHOSEN);
  return (chosen.exists && Number(chosen.textSync())) || Number(piece.name);
}
/** The pieces of a trip that are whole, or not, the last first. */
const piecesOf = (folder: Directory) =>
  foldersIn(folder)
    .map((piece) => ({ at: timeOf(piece), piece }))
    .sort((a, b) => b.at - a.at)
    .map(({ piece }) => piece);
const isWhole = (piece: Directory) => new File(piece, WHOLE).exists;
const lastTime = (trip: Directory) => Math.max(0, ...foldersIn(trip).map(timeOf));

function wholePieces(tripId: string): Directory[] {
  // Letters first: a map without its names is not whole.
  if (!new File(lettersFolder(), ALL_THERE).exists || !lettersOf().every((file) => file.exists)) return [];
  return piecesOf(tripFolder(tripId)).filter(isWhole);
}
/** What a small file of our own says; null: nothing that can be read. */
function wordsIn<T extends object>(file: File): Partial<T> | null {
  const words: unknown = file.exists ? JSON.parse(file.textSync()) : null;
  return typeof words === 'object' ? words : null;
}
const nameIn = (piece: Directory) => wordsIn<PieceName>(new File(piece, WHOLE));
const isOf = (squares: string) => (piece: Directory) => nameIn(piece)?.squares === squares;

function mapIn(piece: Directory): SavedMap {
  const plain = (uri: string) => uri.replace(/\/$/, '');
  return {
    ...(new File(piece, HILLY).exists ? { hills: `${plain(piece.uri)}/{z}/{x}/{y}.png` } : {}),
    letters: `${plain(lettersFolder().uri)}/{fontstack}/{range}.pbf`,
    tiles: `${plain(piece.uri)}/{z}/{x}/{y}.pbf`,
  };
}

/** Where the trip's map is read from, when every one of `tiles` and every letter is on the phone; else null. */
export function savedMap(tripId: string, tiles: readonly Tile[]): SavedMap | null {
  try {
    if (!tiles.length) return null;
    const piece = wholePieces(tripId).find((one) => tiles.every((tile) => fileOf(one, tileName(tile)).exists));
    return piece ? mapIn(piece) : null;
  } catch (error) {
    logEvent('map.saved-read-failed', error);
    return null;
  }
}

/** The trip's last piece, whether or not it has all of the plan as it is now: for when there is no line, and nothing better. */
export function lastMap(tripId: string): SavedMap | null {
  try {
    const [piece] = wholePieces(tripId);
    return piece ? mapIn(piece) : null;
  } catch (error) {
    logEvent('map.saved-read-failed', error);
    return null;
  }
}

/** The version of the trip's piece with these squares (`PieceName`), be it the last to come or not; null: there is none. */
export function savedPiece(tripId: string, squares: string): string | null {
  try {
    const piece = wholePieces(tripId).find(isOf(squares));
    return (piece && nameIn(piece)?.version) ?? null;
  } catch (error) {
    logEvent('map.saved-read-failed', error);
    return null;
  }
}

/** The plan is these squares again: their piece is now the trip's last, which stays when older ones are cleared away. */
export function choosePiece(tripId: string, squares: string) {
  clearAway(() => {
    const [last, ...older] = wholePieces(tripId);
    if (!last || isOf(squares)(last)) return;
    const piece = older.find(isOf(squares));
    if (piece) new File(piece, CHOSEN).writeSync(String(Math.max(Date.now(), timeOf(last) + 1)));
  });
}

/** What the server's answers have taught, kept through a restart. It lies among the maps, and goes with them. */
export interface PieceNotes {
  /** Until when nothing is fetched by itself. */
  rest: number;
  /** Files of a kind this app cannot read. */
  unread: readonly string[];
}
const notesFile = () => new File(root(), 'notes.json');

const NO_NOTES: PieceNotes = { rest: 0, unread: [] };

export function pieceNotes(): PieceNotes {
  try {
    return { ...NO_NOTES, ...wordsIn<PieceNotes>(notesFile()) };
  } catch (error) {
    logEvent('map.notes-read-failed', error);
    return NO_NOTES;
  }
}

export function notePiece(more: Partial<PieceNotes>) {
  try {
    makeFolder(root());
    notesFile().writeSync(JSON.stringify({ ...pieceNotes(), ...more }));
  } catch (error) {
    logEvent('map.notes-write-failed', error);
  }
}

/** A letter file (protocol buffer: field 1 a font, in it field 1 its name and field 2 its range) with no letter in it. */
function emptyLetters(font: string, range: string) {
  const field = (number: number, text: string) => String.fromCharCode(number * 8 + 2, text.length) + text;
  return field(1, field(1, font) + field(2, range));
}

/** Runs `work` on each of `items`, `atOnce` at a time. */
async function inTurn<T>(items: readonly T[], atOnce: number, work: (item: T) => Promise<unknown>, from = 0): Promise<void> {
  if (from >= items.length) return;
  await Promise.all(items.slice(from, from + atOnce).map(work));
  return inTurn(items, atOnce, work, from + atOnce);
}

const makeFolder = (folder: Directory) => folder.create({ idempotent: true, intermediates: true });

/** Puts the letters the app carries where the map reads them, and an empty file for all others. */
async function putLetters(pace: Pace) {
  const done = new File(lettersFolder(), ALL_THERE);
  if (done.exists) return;
  const { localUri } = await Asset.fromModule(require('@/assets/map-letters.zip')).downloadAsync();
  if (!localUri) throw new Error('NoLetters');
  const carried = await unzipAll(await new File(localUri).bytes(), pace);
  const files = MAP_FONTS.flatMap((font) => ALL_LETTERS.map((range) => ({ font, letters: LETTERS.includes(range) ? carried.get(`${font}/${range}.pbf`) : emptyLetters(font, range), range })));
  for (const font of MAP_FONTS) makeFolder(new Directory(lettersFolder(), font));
  await inTurn(files, AT_A_TIME, async ({ font, letters, range }) => {
    if (!letters) throw new Error('NoLetters');
    await new File(lettersFolder(), font, `${range}.pbf`).write(letters);
  });
  await done.write('yes');
}

/** The word that it is whole goes first: one cut short is not taken for a map. */
function drop(piece: Directory) {
  const word = new File(piece, WHOLE);
  if (word.exists) word.delete();
  piece.delete();
}

/** Takes away what is half made. As the app has just started, older pieces too: no map can be drawing from them. */
function tidy(older: boolean) {
  for (const trip of foldersIn(tripsFolder())) {
    let last = false;
    for (const piece of piecesOf(trip)) {
      if (isWhole(piece) && !(older && last)) last = true;
      else drop(piece);
    }
  }
}

/** Makes room for the trip just saved. `underWay`: a traveller in the middle of a trip never loses its map to another's. */
function dropOldTrips(saved: string, underWay: readonly string[]) {
  const staying = new Set([saved, ...underWay.map(folderName)]);
  const trips = foldersIn(tripsFolder()).filter((trip) => piecesOf(trip).some(isWhole));
  const others = trips.filter((trip) => !staying.has(trip.name)).map((trip) => ({ at: lastTime(trip), trip }));
  const room = Math.max(0, MOST_TRIPS - (trips.length - others.length));
  for (const { trip } of others.sort((a, b) => b.at - a.at).slice(room)) {
    piecesOf(trip).forEach(drop);
    if (trip.exists) trip.delete();
  }
}

/** What is over is cleared away as well as it can be: a save does not fail for it. */
function clearAway(work: () => void) {
  try {
    work();
  } catch (error) {
    logEvent('map.clear-failed', error);
  }
}

/** Stops the save under way, and those that wait, at a sign-out. */
let going = new AbortController();
let tidied = false;

/** Not every phone's own signal can throw by itself. */
function goOn(signal: AbortSignal) {
  if (signal.aborted) throw new Error('SignedOut');
}

/** What came of a save. `stopped`: it was not brought, and that is no fault. `unknown`: a kind of file this app cannot read. */
export type Saved = 'failed' | 'saved' | 'stopped' | 'unknown';

/** What to save, and how to come by it. */
interface Order {
  /** Brings the file; null: not now. */
  bring: (signal: AbortSignal) => Promise<Uint8Array | null>;
  name: PieceName;
  squares: readonly string[];
  tripId: string;
  /** The trips under way, asked when there is room to make. */
  underWay: () => readonly string[];
}

async function save({ bring, name, squares, tripId, underWay }: Order, signal: AbortSignal): Promise<Saved> {
  // Signed out since it was asked for, waiting its turn: it is the last person's map.
  if (signal.aborted) return 'failed';
  const trip = tripFolder(tripId);
  let piece: Directory | null = null;
  try {
    clearAway(() => tidy(!tidied));
    tidied = true;
    const file = await bring(signal);
    goOn(signal);
    if (!file) return 'stopped';
    const found = readPiece(file);
    if (!found) return 'unknown';
    const { heights } = found;
    const here = new Set(found.squares.flatMap(({ names }) => names));
    if (!squares.every((square) => here.has(square))) throw new Error('PieceNotWhole');
    const pace = makePace();
    await putLetters(pace);
    goOn(signal);
    // After every other, also on a phone whose clock was put back.
    const folder = new Directory(trip, String(Math.max(Date.now(), lastTime(trip) + 1)));
    piece = folder;
    const columns = [...new Set([...here, ...heights.flatMap(({ names }) => names)].map((square) => square.slice(0, square.lastIndexOf('/'))))];
    // One after another: the page has its turn between.
    await inTurn(columns, 1, (column) => {
      makeFolder(new Directory(folder, column));
      return pace();
    });
    await inTurn(found.squares, 1, async ({ names, zipped }) => {
      const square = await unzipSquare(zipped, pace);
      goOn(signal);
      await Promise.all(names.map((at) => fileOf(folder, at).write(square)));
    });
    await inTurn(heights, 1, async ({ names, png }) => {
      goOn(signal);
      // Its own bytes, and not a look into the whole file's.
      const height = png.slice();
      await Promise.all(names.map((at) => heightOf(folder, at).write(height)));
      await pace();
    });
    goOn(signal);
    if (heights.length) new File(folder, HILLY).writeSync('yes');
    new File(folder, WHOLE).writeSync(JSON.stringify(name));
    clearAway(() => dropOldTrips(trip.name, underWay()));
    return 'saved';
  } catch (error) {
    if (signal.aborted) deleteFiles();
    else {
      logEvent('map.save-failed', error);
      // Half made, it counts for nothing, and else goes before the next save.
      clearAway(() => {
        if (piece?.exists) piece.delete();
      });
    }
    return 'failed';
  }
}

let running: Promise<unknown> = Promise.resolve();

/**
 * Brings a piece to the phone with `bring`, and puts it in the last one's place once it is whole. One after another. Signing
 * out stops it and takes what it had; what the next person asks for waits until that is gone. Never throws.
 */
export function savePiece(tripId: string, squares: readonly string[], name: PieceName, bring: Order['bring'], underWay: Order['underWay'] = () => []): Promise<Saved> {
  const { signal } = going;
  const next = running.then(() => save({ bring, name, squares, tripId, underWay }, signal));
  running = next;
  return next;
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

const listeners = new Set<() => void>();

/** Calls `listener` at each wipe, once the files have gone: what is read again then finds none. */
export function onWipe(listener: () => void) {
  listeners.add(listener);
}

/** Every saved map, for signing out: they say where the traveller goes. So does what MapLibre keeps of the maps it showed. Never throws or waits, so the rest of the sign-out goes on. */
export function deleteSavedMaps() {
  const asked = wipeDue();
  going.abort();
  going = new AbortController();
  deleteFiles();
  for (const listener of listeners) listener();
  forgetSeenMaps();
  // And once more when the save under way has stopped and the last map has gone, for what they still wrote. The next
  // person's saves come after it.
  running = running.then(mapsDown).then(() => {
    if (deleteFiles()) filesGone(asked);
  });
}

/** As the app starts, before any screen: does what a sign-out before it could not finish. With nothing left, it reads that and no more. */
export function finishWipe() {
  const { files, store } = wipeLeft();
  if (files) deleteSavedMaps();
  else if (store) forgetSeenMaps();
}
