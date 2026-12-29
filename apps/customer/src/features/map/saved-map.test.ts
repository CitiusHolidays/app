import { gzipSync, strToU8 } from 'fflate';

import { type Tile, tileName } from './camera';
import { deleteSavedMaps, lastMap, savedMap, savedPiece, savePiece } from './saved-map';

const mockForget = jest.fn();
let mockDown: Promise<void> = Promise.resolve();
const mockGone = jest.fn();
jest.mock('./seen-maps', () => ({ filesGone: () => mockGone(), forgetSeenMaps: () => mockForget(), mapsDown: () => mockDown, wipeDue: () => 1, wipeLeft: () => ({ files: false, store: false }) }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('expo-asset', () => ({ Asset: { fromModule: () => ({ downloadAsync: async () => ({ localUri: 'file:///carried/map-letters.zip' }) }) } }));
/** A phone's files: path → what is in them. */
const mockDisk = new Map<string, Uint8Array>();
/** Called before each file is written. */
let mockWrites: (path: string) => void = () => undefined;
jest.mock('expo-file-system', () => {
  const join = (parts: unknown[]) => parts.map((part) => (typeof part === 'string' ? part : (part as { uri: string }).uri).replace(/\/$/, '')).join('/');
  const nameOf = (uri: string) => uri.replace(/\/$/, '').split('/').at(-1)!;
  class Directory {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = `${join(parts)}/`;
    }
    get name() {
      return nameOf(this.uri);
    }
    get exists() {
      return [...mockDisk.keys()].some((path) => path.startsWith(this.uri));
    }
    create() {
      mockDisk.set(this.uri, new Uint8Array(0));
    }
    delete() {
      if (!this.exists) throw new Error('UnableToDelete');
      for (const path of [...mockDisk.keys()]) if (path.startsWith(this.uri)) mockDisk.delete(path);
    }
    list() {
      const names = new Map<string, boolean>();
      for (const path of mockDisk.keys()) {
        if (!path.startsWith(this.uri) || path === this.uri) continue;
        const [name, ...rest] = path.slice(this.uri.length).split('/');
        names.set(name!, names.get(name!) || rest.length > 0);
      }
      return [...names].map(([name, folder]) => (folder ? new Directory(this, name) : new File(this, name)));
    }
  }
  class File {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(parts);
    }
    get name() {
      return nameOf(this.uri);
    }
    get exists() {
      return mockDisk.has(this.uri);
    }
    delete() {
      mockDisk.delete(this.uri);
    }
    async bytes() {
      return new Uint8Array(jest.requireActual('node:fs').readFileSync('assets/map-letters.zip'));
    }
    textSync() {
      return String.fromCharCode(...mockDisk.get(this.uri)!);
    }
    async write(content: string | Uint8Array) {
      this.writeSync(content);
    }
    writeSync(content: string | Uint8Array) {
      mockWrites(this.uri);
      // As the phone does, it makes no folder.
      const folder = `${this.uri.slice(0, this.uri.lastIndexOf('/'))}/`;
      if (![...mockDisk.keys()].some((path) => path.startsWith(folder))) throw new Error(`UnableToWrite ${this.uri}`);
      mockDisk.set(this.uri, typeof content === 'string' ? Uint8Array.from(content, (letter) => letter.charCodeAt(0)) : content);
    }
  }
  return { Directory, File, Paths: { document: { parentDirectory: { uri: 'file:///home/' }, uri: 'file:///app/' } } };
});

const TILES: Tile[] = Array.from({ length: 20 }, (_, index) => ({ x: 2890 + index, y: 1635, z: 12 }));
const NAMES = TILES.map(tileName);
const ROOT = 'file:///app/saved-map';

/** A piece as the server sends it, `said` in each of its squares. */
function pieceOf(names: readonly string[], said = 'town', v = 1) {
  const squares = names.map((name) => gzipSync(strToU8(`${said} ${name}`)));
  let at = 0;
  const tiles = squares.map((square, index) => {
    const entry = [names[index], at, square.length];
    at += square.length;
    return entry;
  });
  const index = strToU8(JSON.stringify({ tiles, v }));
  const start = new Uint8Array(4);
  new DataView(start.buffer).setUint32(0, index.length, true);
  return Uint8Array.from([start, index, ...squares].flatMap((part) => [...part]));
}
const name = (version = 'v1', squares = 'plan') => ({ squares, version });
/** The trip's piece, brought and kept. */
const keep = (tripId = 'trip-1', names: readonly string[] = NAMES, said?: string, version?: string) => savePiece(tripId, names, name(version), async () => pieceOf(names, said));
const drawn = (from: { tiles: string } | null, tile: string) => {
  const [z, x, y] = tile.split('/');
  const square = from && mockDisk.get(from.tiles.replace('{z}', z!).replace('{x}', x!).replace('{y}', y!));
  return square ? String.fromCharCode(...square) : null;
};
const squaresOnDisk = () => [...mockDisk.keys()].filter((path) => /\/trips\/.*\.pbf$/.test(path));

let clock = 0;
beforeEach(() => {
  mockDisk.clear();
  mockWrites = () => undefined;
  mockDown = Promise.resolve();
  jest.clearAllMocks();
  // The tests' own days: each piece comes a second after the last.
  clock = 1_800_000_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => (clock += 1000));
});
afterEach(() => jest.restoreAllMocks());

describe('the map kept on the phone', () => {
  it('is there once every file is, and is read from the phone', async () => {
    expect(savedMap('trip-1', TILES)).toBeNull();
    expect(await keep()).toBe('saved');
    const from = savedMap('trip-1', TILES)!;
    expect(from.letters).toBe(`${ROOT}/letters/{fontstack}/{range}.pbf`);
    for (const tile of NAMES) expect(drawn(from, tile)).toBe(`town ${tile}`);
    expect(savedPiece('trip-1')).toEqual(name());
    // A stop added since then is not in it: with no line, the rest is still drawn.
    expect(savedMap('trip-1', [...TILES, { x: 1, y: 1, z: 12 }])).toBeNull();
    expect(lastMap('trip-1')).toEqual(from);
    expect(savedMap('trip-2', TILES)).toBeNull();
    expect(savedMap('trip-1', [])).toBeNull();
  });

  it('has a file for every letter there is, those of the app’s own names with letters in them', async () => {
    await keep();
    const letters = [...mockDisk].filter(([path]) => /\/letters\/.*\.pbf$/.test(path));
    expect(letters).toHaveLength(512);
    expect(letters.filter(([, { length }]) => length > 1000)).toHaveLength(8);
    // An empty one still says which it is.
    const arabic = String.fromCharCode(...mockDisk.get(`${ROOT}/letters/Noto Sans Bold/1536-1791.pbf`)!);
    expect(arabic).toBe('\n\u001b\n\u000eNoto Sans Bold\u0012\u00091536-1791');
  });

  it.each([
    ['a square', /12\/2895\/1635\.pbf$/],
    ['a file of letters', /Noto Sans Bold\/256-511\.pbf$/],
    ['the word that there is a file for every letter', /all-there$/],
    ['the word that the last square was written', /whole\.json$/],
  ])('is not whole without %s', async (_, file) => {
    await keep();
    const path = [...mockDisk.keys()].find((one) => file.test(one))!;
    expect(mockDisk.delete(path)).toBe(true);
    expect(savedMap('trip-1', TILES)).toBeNull();
  });

  it('takes nothing half made for a map, wherever a save is cut short, and is whole at the next', async () => {
    await keep('trip-9');
    // The first square, one in the middle, the last, and the word that it is whole.
    for (const stop of [1, 11, 20, 21]) {
      let written = 0;
      mockWrites = (path) => {
        if (path.includes('/trips/') && (written += 1) >= stop) throw new Error('DiskFull');
      };
      expect(await keep()).toBe('failed');
      expect(lastMap('trip-1')).toBeNull();
      expect(squaresOnDisk().filter((path) => path.includes('trip-1'))).toEqual([]);
    }
    mockWrites = () => undefined;
    expect(await keep()).toBe('saved');
  });

  it('counts a folder left by an app that was closed in the middle for nothing, and clears it away', async () => {
    await keep('trip-9');
    const half = `${ROOT}/trips/trip-1/1900000000000/12/2890/1635.pbf`;
    mockDisk.set(half, strToU8('half'));
    expect(lastMap('trip-1')).toBeNull();
    expect(await keep()).toBe('saved');
    expect(mockDisk.has(half)).toBe(false);
  });

  it('puts a new piece in the place of the last only when it is whole, and leaves the map that is up its own', async () => {
    await keep('trip-1', NAMES, 'old');
    const up = savedMap('trip-1', TILES)!;
    mockWrites = (path) => {
      if (path.endsWith('2900/1635.pbf')) throw new Error('DiskFull');
    };
    expect(await keep('trip-1', NAMES, 'new', 'v2')).toBe('failed');
    expect(savedMap('trip-1', TILES)).toEqual(up);
    expect(savedPiece('trip-1')).toEqual(name('v1'));
    let seen: unknown = null;
    mockWrites = (path) => {
      if (path.endsWith('2909/1635.pbf')) seen = savedMap('trip-1', TILES);
    };
    expect(await keep('trip-1', NAMES, 'new', 'v2')).toBe('saved');
    // Until the last square was there, the old one was the map.
    expect(seen).toEqual(up);
    expect(drawn(savedMap('trip-1', TILES), NAMES[0]!)).toBe(`new ${NAMES[0]}`);
    expect(savedPiece('trip-1')).toEqual(name('v2'));
    expect(drawn(up, NAMES[0]!)).toBe(`old ${NAMES[0]}`);
  });

  it('refuses a piece with a square missing, one of another kind, and one that is no piece', async () => {
    expect(await savePiece('trip-1', NAMES, name(), async () => pieceOf(NAMES.slice(1)))).toBe('failed');
    expect(await savePiece('trip-1', NAMES, name(), async () => pieceOf(NAMES, 'town', 2))).toBe('unknown');
    expect(await savePiece('trip-1', NAMES, name(), async () => strToU8('<html>Sign in</html>'))).toBe('failed');
    expect(await savePiece('trip-1', NAMES, name(), async () => Promise.reject(new TypeError('Network request failed')))).toBe('failed');
    expect(squaresOnDisk()).toEqual([]);
  });

  it('keeps three trips, and lets go of the one saved longest ago', async () => {
    for (const trip of ['a', 'b', 'c', 'a', 'd']) expect(await keep(trip)).toBe('saved');
    expect(['a', 'b', 'c', 'd'].filter((trip) => savedMap(trip, TILES))).toEqual(['a', 'c', 'd']);
  });

  it('brings one after another', async () => {
    const order: string[] = [];
    const slow = (trip: string) => savePiece(trip, NAMES, name(), async () => {
      order.push(`${trip} begins`);
      await new Promise((resolve) => setTimeout(resolve, 5));
      order.push(`${trip} ends`);
      return pieceOf(NAMES);
    });
    await Promise.all([slow('a'), slow('b')]);
    expect(order).toEqual(['a begins', 'a ends', 'b begins', 'b ends']);
  });

  it('is never fetched from the maps’ own server, and from ours in one place', () => {
    const { readdirSync, readFileSync } = jest.requireActual<{ readdirSync: (path: string, options: { recursive: true }) => string[]; readFileSync: (path: string, encoding: 'utf8') => string }>('node:fs');
    const code = readdirSync('src', { recursive: true }).filter((path) => /(?<!\.test)\.tsx?$/.test(path)).map((path) => ({ path: path.replaceAll('\\', '/'), text: readFileSync(`src/${path}`, 'utf8') }));
    expect(code.length).toBeGreaterThan(200);
    // The map asks for what it shows (`style.ts`); one question is whether that server answers (`maps-answer.ts`).
    expect(code.filter(({ text }) => /openfreemap\.org\/|\b(?:TILES|LETTERS)_URL\b/.test(text)).map(({ path }) => path).sort()).toEqual(['features/map/maps-answer.ts', 'features/map/style.ts']);
    expect(code.filter(({ text }) => /downloadFileAsync|createDownloadTask|OfflineManager\.createPack/.test(text)).map(({ path }) => path)).toEqual([]);
    expect(code.filter(({ text }) => /\bsavePiece\(/.test(text)).map(({ path }) => path).sort()).toEqual(['features/map/saved-map.ts', 'features/map/trip-piece.ts']);
    expect(code.find(({ path }) => path === 'features/map/trip-piece.ts')!.text.match(/\bfetch\([^,]*/g)).toEqual(['fetch(url']);
  });

  it('never fails a sign-out, whatever the phone says to deleting it', async () => {
    await keep();
    const { Directory } = jest.requireMock<{ Directory: { prototype: { delete: () => void } } }>('expo-file-system');
    const refuse = jest.spyOn(Directory.prototype, 'delete').mockImplementation(() => {
      throw new Error('UnableToDelete');
    });
    expect(() => deleteSavedMaps()).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    // It stays due, for the next start.
    expect(mockGone).not.toHaveBeenCalled();
    refuse.mockRestore();
  });

  it('is gone after signing out, every trip of it, and what came while the last map was still going', async () => {
    await keep('trip-1');
    await keep('trip-2');
    mockDisk.set('file:///home/tmp/MLRNStyleJSON/1.json', strToU8('{}'));
    deleteSavedMaps();
    expect([...mockDisk.keys()]).toEqual([]);
    // And what MapLibre keeps of the maps it showed.
    expect(mockForget).toHaveBeenCalled();
    mockDisk.set('file:///home/tmp/MLRNStyleJSON/2.json', strToU8('{}'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect([...mockDisk.keys()]).toEqual([]);
    expect(mockGone).toHaveBeenCalled();
  });

  it.each([
    ['while it is fetched', 0],
    ['as its first square is written', 1],
    ['as its last is', 20],
  ])('leaves nothing of a save that a sign-out finds under way, %s', async (_, at) => {
    await keep('trip-9');
    let told: AbortSignal | null = null;
    let written = 0;
    mockWrites = (path) => {
      if (path.includes('/trips/trip-1/') && (written += 1) === at) deleteSavedMaps();
    };
    const waits = keep('trip-2');
    const save = savePiece('trip-1', NAMES, name(), async (signal) => {
      told = signal;
      if (at === 0) deleteSavedMaps();
      return pieceOf(NAMES);
    });
    expect(await waits).toBe('saved');
    expect(await save).toBe('failed');
    expect(told!.aborted).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect([...mockDisk.keys()]).toEqual([]);
  });

  it('begins nothing for the next person before the last one’s is gone for good', async () => {
    await keep();
    let letGo = () => {};
    mockDown = new Promise((resolve) => (letGo = resolve));
    // Asked for by the last person, and still waiting its turn.
    const last = jest.fn(async () => pieceOf(NAMES));
    const lastOne = savePiece('trip-1', NAMES, name(), last);
    deleteSavedMaps();
    const next = jest.fn(async () => pieceOf(NAMES, 'theirs'));
    const saved = savePiece('trip-1', NAMES, name(), next);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(next).not.toHaveBeenCalled();
    // The map still going writes one thing more.
    mockDisk.set(`${ROOT}/late`, strToU8('last person'));
    letGo();
    expect(await saved).toBe('saved');
    expect(await lastOne).toBe('failed');
    expect(last).not.toHaveBeenCalled();
    expect(mockDisk.has(`${ROOT}/late`)).toBe(false);
    expect(drawn(savedMap('trip-1', TILES), NAMES[0]!)).toBe(`theirs ${NAMES[0]}`);
  });
});
