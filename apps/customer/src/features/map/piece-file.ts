import { Gunzip } from 'fflate';

/**
 * The file a trip's map comes in from our own server, and how it is taken apart: 4 bytes with the length of the index, the
 * index (`{"v":1,"tiles":[["z/x/y", offset, length], …],"heights":[…]}`, counted from its own end), then the squares, each
 * gzipped, and the heights its hills are drawn from, each a PNG as it is. A file with no heights is whole too. Many a square
 * takes longer to unzip than one picture of the page may, so nothing here works for longer than `STEP_MS` at a time.
 */

/** The kind of file this app can read, `v` in its index. */
export const KNOWN = 1;
/** The page has the phone back after this long, for at least as long again. */
export const STEP_MS = 4;
/** What is unzipped between two looks at the clock. */
const BITE = 2048;
/** No square is near this large: one that is, is no square. */
const MOST_BYTES = 8_000_000;

export interface Square {
  /** "z/x/y": more than one, where they are alike (the open sea). */
  names: string[];
  /** As it came, still zipped; empty: there is nothing on the map there. */
  zipped: Uint8Array;
}

export interface Height {
  /** "z/x/y": more than one, where they are alike. */
  names: string[];
  png: Uint8Array;
}

export interface Piece {
  /** Those that can be drawn. One the source did not have, or that is no picture, is left out: it is flat there. */
  heights: Height[];
  squares: Square[];
}

/** Gives the page its turn whenever the last one is used up. */
export function makePace(now: () => number = () => performance.now()) {
  let since = now();
  return async () => {
    if (now() - since < STEP_MS) return;
    await new Promise((resolve) => setTimeout(resolve, STEP_MS));
    since = now();
  };
}
export type Pace = ReturnType<typeof makePace>;

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** What the file itself is to blame for: it is the same however often it is fetched. */
export class BrokenPiece extends Error {}
/** Whatever goes wrong in `work` lies in the file, but for a phone that has no room left to think. */
async function ofFile<T>(work: () => Promise<T> | T): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw error instanceof RangeError ? error : new BrokenPiece(String((error as Error | null)?.message));
  }
}

/**
 * Where in the file each of the names in `wanted` lies, those in the same place once. What was not asked for is not looked at:
 * any number of names can point at the same bytes, and a small file would fill the phone. A `bad` entry throws, or is left out.
 */
function partsOf(list: readonly unknown[], wanted: readonly string[], file: Uint8Array, start: number, bad: (why: string) => void) {
  const left = new Set(wanted);
  const parts = new Map<string, { bytes: Uint8Array; names: string[] }>();
  for (const entry of list) {
    const [name, offset, length] = Array.isArray(entry) ? (entry as unknown[]) : [];
    if (typeof name !== 'string' || !isCount(offset) || !isCount(length)) {
      bad('PieceIndex');
      continue;
    }
    if (start + offset + length > file.length) {
      bad('PieceTooShort');
      continue;
    }
    // A name becomes a path on the phone, so it is one of our own, and each is written once.
    if (!left.delete(name)) continue;
    const at = length === 0 ? 'nothing' : `${offset} ${length}`;
    const same = parts.get(at);
    if (same) same.names.push(name);
    else parts.set(at, { bytes: file.subarray(start + offset, start + offset + length), names: [name] });
  }
  return { left, parts: [...parts.values()] };
}

/** The server takes none larger from their source. */
const MOST_HEIGHT_BYTES = 256 * 1024;
/** How a PNG of 256 by 256 points begins, up to the depth of its colours, and how every PNG ends. */
const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 1, 0, 0, 0, 1, 0];
const PNG_END = [0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];
const isHeight = (png: Uint8Array) => png.length <= MOST_HEIGHT_BYTES && png.length > PNG_START.length + PNG_END.length && PNG_START.every((byte, at) => png[at] === byte) && PNG_END.every((byte, at) => png[png.length - PNG_END.length + at] === byte);

/** What was asked for: the names of squares and of heights. */
export interface Wanted {
  heights: readonly string[];
  squares: readonly string[];
}

function read(file: Uint8Array, wanted: Wanted): Piece | null {
  if (file.length < 4) throw new Error('PieceTooShort');
  const start = 4 + new DataView(file.buffer, file.byteOffset, 4).getUint32(0, true);
  if (start > file.length) throw new Error('PieceTooShort');
  const index = JSON.parse(new TextDecoder().decode(file.subarray(4, start))) as { heights?: unknown; tiles?: unknown; v?: unknown } | null;
  if (index?.v !== KNOWN) return null;
  if (!Array.isArray(index.tiles)) throw new Error('PieceIndex');
  const squares = partsOf(index.tiles, wanted.squares, file, start, (why) => {
    throw new Error(why);
  });
  if (squares.left.size) throw new Error('PieceNotWhole');
  // The map is whole without them: nothing that is wrong with a height is wrong with the rest.
  const heights = partsOf(Array.isArray(index.heights) ? index.heights : [], wanted.heights, file, start, () => undefined);
  return {
    heights: heights.parts.flatMap(({ bytes, names }) => (isHeight(bytes) ? { names, png: bytes } : [])),
    squares: squares.parts.map(({ bytes, names }) => ({ names, zipped: bytes })),
  };
}
/** What there is in a file of what was asked for: every square, and the heights that are good; null: a file of a later kind. One that is cut short, lacks a square or makes no sense throws `BrokenPiece`. */
export const readPiece = (file: Uint8Array, wanted: Wanted) => ofFile(() => read(file, wanted));

function joined(parts: readonly Uint8Array[], size: number) {
  const whole = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

/** Hands `zipped` over a bite at a time, one after another, with a rest for the page between. */
async function inBites(zipped: Uint8Array, pace: Pace, push: (bite: Uint8Array, last: boolean) => void, from = 0): Promise<void> {
  const to = Math.min(zipped.length, from + BITE);
  push(zipped.subarray(from, to), to === zipped.length);
  await pace();
  if (to < zipped.length) return inBites(zipped, pace, push, to);
}

/** CRC-32 as gzip has it, for each value of a byte. */
const CRC = Uint32Array.from({ length: 256 }, (_, value) => {
  let rest = value;
  for (let bit = 0; bit < 8; bit += 1) rest = rest & 1 ? (rest >>> 1) ^ 0xedb88320 : rest >>> 1;
  return rest;
});
/** Goes on counting from `sum` over `part`. */
function crcOf(part: Uint8Array, sum: number) {
  let rest = sum;
  for (let index = 0; index < part.length; index += 1) rest = CRC[(rest ^ part[index]!) & 0xff]! ^ (rest >>> 8);
  return rest;
}

async function unzip(zipped: Uint8Array, pace: Pace): Promise<Uint8Array> {
  if (zipped.length === 0) return zipped;
  const parts: Uint8Array[] = [];
  let size = 0;
  let sum = 0xffffffff;
  const gunzip = new Gunzip((part) => {
    size += part.length;
    if (size > MOST_BYTES) throw new Error('SquareTooLarge');
    sum = crcOf(part, sum);
    parts.push(part);
  });
  await inBites(zipped, pace, (bite, last) => gunzip.push(bite, last));
  // A gzip file ends in the sum of its bytes and their number: one that was cut short, or changed on the way, does not match them.
  const { buffer, byteOffset, length } = zipped;
  if (length < 18) throw new Error('SquareBroken');
  const end = new DataView(buffer, byteOffset + length - 8, 8);
  if (end.getUint32(0, true) !== (sum ^ 0xffffffff) >>> 0 || end.getUint32(4, true) !== size) throw new Error('SquareBroken');
  return joined(parts, size);
}
/** One square, unzipped. One that is broken throws `BrokenPiece`. */
export const unzipSquare = (zipped: Uint8Array, pace: Pace) => ofFile(() => unzip(zipped, pace));
