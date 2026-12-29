import { Gunzip, Unzip, UnzipInflate } from 'fflate';

/**
 * The file a trip's map comes in from our own server, and how it is taken apart: 4 bytes with the length of the index, the
 * index (`{"v":1,"tiles":[["z/x/y", offset, length], …]}`, counted from its own end), then the squares, each gzipped. Many a
 * square takes longer to unzip than one picture of the page may, so nothing here works for longer than `STEP_MS` at a time.
 */

/** The version of the file this app can read. */
const KNOWN = 1;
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

const NAME = /^\d{1,2}\/\d{1,8}\/\d{1,8}$/;
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** The squares of a file; null: a file of a later kind. One that is cut short or makes no sense throws. */
export function readPiece(file: Uint8Array): Square[] | null {
  if (file.length < 4) throw new Error('PieceTooShort');
  const start = 4 + new DataView(file.buffer, file.byteOffset, 4).getUint32(0, true);
  if (start > file.length) throw new Error('PieceTooShort');
  const index = JSON.parse(new TextDecoder().decode(file.subarray(4, start))) as { tiles?: unknown; v?: unknown } | null;
  if (index?.v !== KNOWN) return null;
  if (!Array.isArray(index.tiles)) throw new Error('PieceIndex');
  const squares = new Map<string, Square>();
  for (const entry of index.tiles as unknown[]) {
    const [name, offset, length] = Array.isArray(entry) ? (entry as unknown[]) : [];
    // A name becomes a path on the phone: only numbers may be in it.
    if (typeof name !== 'string' || !NAME.test(name) || !isCount(offset) || !isCount(length)) throw new Error('PieceIndex');
    if (start + offset + length > file.length) throw new Error('PieceTooShort');
    const at = length === 0 ? 'nothing' : `${offset} ${length}`;
    const same = squares.get(at);
    if (same) same.names.push(name);
    else squares.set(at, { names: [name], zipped: file.subarray(start + offset, start + offset + length) });
  }
  return [...squares.values()];
}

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

/** One square, unzipped. */
export async function unzipSquare(zipped: Uint8Array, pace: Pace): Promise<Uint8Array> {
  if (zipped.length === 0) return zipped;
  const parts: Uint8Array[] = [];
  let size = 0;
  const gunzip = new Gunzip((part) => {
    size += part.length;
    if (size > MOST_BYTES) throw new Error('SquareTooLarge');
    parts.push(part);
  });
  await inBites(zipped, pace, (bite, last) => gunzip.push(bite, last));
  // A gzip file ends in its own length: one that was cut short does not match it.
  const { buffer, byteOffset, length } = zipped;
  if (length < 18 || new DataView(buffer, byteOffset + length - 4, 4).getUint32(0, true) !== size) throw new Error('SquareTooShort');
  return joined(parts, size);
}

/** The files in a zip, by name. */
export async function unzipAll(zipped: Uint8Array, pace: Pace): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  let failed: Error | null = null;
  const unzip = new Unzip((file) => {
    const parts: Uint8Array[] = [];
    let size = 0;
    file.ondata = (error, part, last) => {
      failed ??= error;
      if (error) return;
      size += part.length;
      parts.push(part);
      if (last) files.set(file.name, joined(parts, size));
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  await inBites(zipped, pace, (bite, last) => unzip.push(bite, last));
  if (failed) throw failed;
  return files;
}
