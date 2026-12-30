import { gzipSync, strToU8 } from 'fflate';

import { heightOf } from '@/test/phone-files';

import { BrokenPiece, makePace, readPiece, STEP_MS, unzipSquare } from './piece-file';

/** The file as the server makes it. */
function pieceOf(tiles: unknown, squares: readonly Uint8Array[] = [], v: unknown = 1, heights?: unknown) {
  const index = strToU8(JSON.stringify({ heights, tiles, v }));
  const file = new Uint8Array(4 + index.length + squares.reduce((sum, { length }) => sum + length, 0));
  new DataView(file.buffer).setUint32(0, index.length, true);
  file.set(index, 4);
  let at = 4 + index.length;
  for (const square of squares) {
    file.set(square, at);
    at += square.length;
  }
  return file;
}
/** Bytes that do not shrink to nothing. */
function noise(length: number) {
  let state = 7;
  return Uint8Array.from({ length }, () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state >>> 24;
  });
}
const TOWN = noise(40_000);
const SEA = strToU8('sea');
const town = gzipSync(TOWN);
const sea = gzipSync(SEA);
const pace = async () => undefined;

const SERVERS = 'VAAAAHsidiI6MSwidGlsZXMiOltbIjE0LzE2MzgzLzE2MzgzIiwwLDBdLFsiMTQvMjAwMC84MTkyIiwwLDg1XSxbIjE0LzIwMDEvODE5MiIsMCw4NV1dfR+LCAAAAAAAAP+TsuNiLU8sSS0SUuDY9Wjq3N+zD//0EGJiYJBgVuLjrK+XanBiYGhw+u/IwC/FmpyTWFysxM7Fmp+cmpin0aBQwQQA+WkfS0AAAAA=';

/** What there is of `squares` and `heights` in a file. */
const read = (file: Uint8Array, squares: readonly string[], heights: readonly string[] = []) => readPiece(file, { heights, squares });

describe('the file a trip’s map comes in', () => {
  it('is taken apart into its squares, those alike once, and those with nothing in them empty', async () => {
    const { heights, squares } = (await read(pieceOf([['12/1/2', 0, town.length], ['12/1/3', town.length, sea.length], ['12/1/4', town.length, sea.length], ['12/1/5', 0, 0], ['12/1/6', 9, 0]], [town, sea]), ['12/1/2', '12/1/3', '12/1/4', '12/1/5', '12/1/6']))!;
    expect(heights).toEqual([]);
    expect(squares.map(({ names }) => names)).toEqual([['12/1/2'], ['12/1/3', '12/1/4'], ['12/1/5', '12/1/6']]);
    const [first, second, third] = await Promise.all(squares.map(({ zipped }) => unzipSquare(zipped, pace)));
    expect(first).toEqual(TOWN);
    expect(second).toEqual(SEA);
    expect(third).toHaveLength(0);
  });

  it('is read as the server’s own cutter makes it: two squares of sea that are one, and one with nothing in it', async () => {
    // From the server's test pack. Map data © OpenStreetMap contributors, OpenMapTiles.
    const { createHash } = jest.requireActual<{ createHash: (kind: string) => { update: (bytes: Uint8Array) => { digest: (as: string) => string } } }>('node:crypto');
    const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
    const file = Uint8Array.from(atob(SERVERS), (letter) => letter.charCodeAt(0));
    expect(sha(file)).toBe('6620204e0eefaac1e888d8df1ab66e1505bc4303ca809e167721b37c2aae0f11');
    const { heights, squares } = (await read(file, ['14/16383/16383', '14/2000/8192', '14/2001/8192']))!;
    expect(heights).toEqual([]);
    expect(squares.map(({ names }) => names)).toEqual([['14/16383/16383'], ['14/2000/8192', '14/2001/8192']]);
    expect(await unzipSquare(squares[0]!.zipped, pace)).toHaveLength(0);
    expect(sha(await unzipSquare(squares[1]!.zipped, pace))).toBe('e9846a6809f190e01fd7328ddeb5238a381476c0cff3be7d38d1280d808c6acc');
  });

  it('takes no square with a bit of it changed for the one that was sent', async () => {
    const sent = strToU8('Srinagar, Gulmarg, Pahalgam and Srinagar');
    const zipped = gzipSync(sent);
    const taken: number[] = [];
    for (let at = 0; at < zipped.length; at += 1) {
      const wrong = zipped.slice();
      wrong[at]! ^= 1;
      const square = await unzipSquare(wrong, pace).catch(() => null);
      // What gzip's own head says of the time and the system changes nothing.
      if (square && String(square) !== String(sent)) taken.push(at);
    }
    expect(taken).toEqual([]);
  });

  it('is read from anywhere in a larger buffer', async () => {
    const file = pieceOf([['1/0/0', 0, sea.length]], [sea]);
    const buffer = new Uint8Array(file.length + 3);
    buffer.set(file, 3);
    expect((await read(buffer.subarray(3), ['1/0/0']))!.squares[0]!.zipped).toEqual(sea);
  });

  it('has the heights beside the squares, as they are, those alike once', async () => {
    const [hill, flat] = [heightOf('hill'), heightOf('flat')];
    const from = town.length + hill.length;
    const file = pieceOf([['12/1/2', 0, town.length]], [town, hill, flat], 1, [['12/1/2', town.length, hill.length], ['5/1/1', from, flat.length], ['5/1/2', from, flat.length]]);
    const { heights, squares } = (await read(file, ['12/1/2'], ['12/1/2', '5/1/1', '5/1/2']))!;
    expect(squares.map(({ names }) => names)).toEqual([['12/1/2']]);
    expect(heights).toEqual([{ names: ['12/1/2'], png: hill }, { names: ['5/1/1', '5/1/2'], png: flat }]);
  });

  it('leaves out a height that is no picture of 256 by 256, or far too large for one, and keeps all else', async () => {
    const hill = heightOf('hill');
    const small = hill.slice();
    small[18] = 0;
    small[19] = 128;
    const bad = [strToU8('<Error><Code>AccessDenied</Code><Message>A page of words in its place</Message></Error>'), hill.slice(0, -1), small, hill.subarray(0, 20), new Uint8Array(0), heightOf('x'.repeat(256 * 1024))];
    let at = sea.length;
    const entries = [...bad, hill].map((png, index) => {
      const entry = [`12/1/${index}`, at, png.length];
      at += png.length;
      return entry;
    });
    const { heights, squares } = (await read(pieceOf([['12/1/2', 0, sea.length]], [sea, ...bad, hill], 1, entries), ['12/1/2'], entries.map(([name]) => String(name))))!;
    expect(squares).toHaveLength(1);
    expect(heights).toEqual([{ names: ['12/1/6'], png: hill }]);
  });

  it('of a later kind is no piece', async () => {
    expect(await read(pieceOf([], [], 2), [])).toBeNull();
    expect(await read(pieceOf('anything', [], '1'), [])).toBeNull();
  });

  it.each([
    ['empty', new Uint8Array(0)],
    ['cut in its index', pieceOf([['1/0/0', 0, sea.length]], [sea]).subarray(0, 12)],
    ['cut in its squares', pieceOf([['1/0/0', 0, sea.length]], [sea]).subarray(0, -1)],
    ['a page of words', strToU8('<html>Sign in to this network</html>')],
    ['with a name that is a way out of its folder', pieceOf([['../../1', 0, 0]])],
    ['with a name of another kind', pieceOf([[7, 0, 0]])],
    ['with a place before its start', pieceOf([['1/0/0', -4, 4]])],
    ['with no list', pieceOf(null)],
  ])('%s is refused, and the file is to blame', async (_, file) => {
    await expect(read(file, ['1/0/0'])).rejects.toThrow(BrokenPiece);
  });

  it.each([
    ['is no list', 'none'],
    ['is a number', 7],
    ['is null', null],
    ['has an entry that is none', [5]],
    ['has a name that is a way out of its folder', [['../../1', 0, heightOf('hill').length]]],
    ['has a place beyond the end', [['12/1/1', 0, 9_999_999]]],
    ['has a length below nothing', [['12/1/1', 0, -4]]],
  ])('loses nothing but the height when their list %s', async (_, list) => {
    const hill = heightOf('hill');
    const entries = Array.isArray(list) ? [...list, ['12/1/2', 0, hill.length]] : list;
    const { heights, squares } = (await read(pieceOf([['12/1/2', 0, 0]], [hill], 1, entries), ['12/1/2'], ['12/1/1', '12/1/2']))!;
    expect(squares).toHaveLength(1);
    expect(heights).toEqual(Array.isArray(list) ? [{ names: ['12/1/2'], png: hill }] : []);
  });

  it('gives only what was asked for, and each once, however many names the file has', async () => {
    const hill = heightOf('hill');
    const many = Array.from({ length: 3000 }, (_, x) => [`12/9/${x}`, 0, sea.length]);
    const hills = Array.from({ length: 3000 }, (_, x) => [`12/${x % 2 ? 9 : 1}/2`, sea.length, hill.length]);
    const { heights, squares } = (await read(pieceOf([...many, ...Array.from({ length: 3000 }, () => ['12/1/2', 0, sea.length])], [sea, hill], 1, hills), ['12/1/2'], ['12/1/2']))!;
    expect(squares.map(({ names }) => names)).toEqual([['12/1/2']]);
    expect(heights.map(({ names }) => names)).toEqual([['12/1/2']]);
  });

  it('holds no square that was cut short, or is no square', async () => {
    await expect(unzipSquare(town.subarray(0, -9), pace)).rejects.toThrow();
    await expect(unzipSquare(town.subarray(0, 5000), pace)).rejects.toThrow();
    await expect(unzipSquare(noise(300), pace)).rejects.toThrow();
    // A few bytes that would fill the phone.
    await expect(unzipSquare(gzipSync(new Uint8Array(9_000_000)), pace)).rejects.toThrow('SquareTooLarge');
  });

  it('gives the page its turn before a step has gone on too long', async () => {
    let clock = 0;
    let longest = 0;
    let since = 0;
    const real = makePace(() => clock);
    const turns = jest.spyOn(globalThis, 'setTimeout');
    // Each bite takes a millisecond of this clock.
    await unzipSquare(town, async () => {
      clock += 1;
      longest = Math.max(longest, clock - since);
      const before = turns.mock.calls.length;
      await real();
      if (turns.mock.calls.length > before) since = clock;
    });
    turns.mockRestore();
    expect(clock).toBeGreaterThan(STEP_MS * 3);
    expect(longest).toBe(STEP_MS);
  });
});
