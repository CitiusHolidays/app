import { customerTheme } from '@citius/ui';
import { gzipSync, strToU8 } from 'fflate';
import { Platform } from 'react-native';

import type * as PhoneFiles from '@/test/phone-files';
import { heightOf, phoneFiles, pieceOf } from '@/test/phone-files';

import { type Tile, tileName } from './camera';
import type * as SavedMaps from './saved-map';
import { choosePiece, deleteSavedMaps, finishWipe, lastMap, notePiece, pieceNotes, savedMap, savedPiece, savePiece } from './saved-map';
import { hillsOf } from './style';

const mockForget = jest.fn();
let mockDown: Promise<void> = Promise.resolve();
const mockGone = jest.fn();
jest.mock('./seen-maps', () => ({ filesGone: () => mockGone(), forgetSeenMaps: () => mockForget(), mapsDown: () => mockDown, wipeDue: () => 1, wipeLeft: () => ({ files: false, store: false }) }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
/** The folders the phone was asked to leave out of its backup, and what lay in each then. */
const mockLeftOut: { files: number; path: string }[] = [];
let mockRefuses = false;
jest.mock('react-native-blob-util', () => ({
  __esModule: true,
  default: {
    ios: {
      excludeFromBackupKey: async (path: string) => {
        if (mockRefuses) throw new Error('setResourceValue failed');
        const { phoneFiles: phone } = jest.requireMock<typeof PhoneFiles>('expo-file-system');
        mockLeftOut.push({ files: [...phone.disk.keys()].filter((one) => one.startsWith(`file://${path}/`) && !one.endsWith('/')).length, path });
      },
    },
  },
}));
jest.mock('expo-file-system', () => jest.requireActual('@/test/phone-files'));
const { disk } = phoneFiles;

const TILES: Tile[] = Array.from({ length: 20 }, (_, index) => ({ x: 2890 + index, y: 1635, z: 12 }));
const NAMES = TILES.map(tileName);
const ROOT = 'file:///app/saved-map';

const name = (version = 'v1', squares = 'plan') => ({ squares, version });
/** The trip's piece, brought and kept. */
const keep = (tripId = 'trip-1', names: readonly string[] = NAMES, said?: string, version?: string) => savePiece(tripId, names, name(version), async () => pieceOf(names, said));
const drawn = (from: { tiles: string } | null, tile: string) => {
  const [z, x, y] = tile.split('/');
  const square = from && disk.get(from.tiles.replace('{z}', z!).replace('{x}', x!).replace('{y}', y!));
  return square ? String.fromCharCode(...square) : null;
};
const HEIGHTS = { '11/1445/817': heightOf('hill'), '11/1446/817': heightOf('far hill') };
const keepHilly = (tripId = 'trip-1', version = 'v1') => savePiece(tripId, NAMES, name(version), async () => pieceOf(NAMES, 'town', 1, HEIGHTS));
/** What the map finds where it is told to look for a height. */
const height = (from: { hills?: string } | null, tile: string) => {
  const [z, x, y] = tile.split('/');
  return from?.hills && disk.get(from.hills.replace('{z}', z!).replace('{x}', x!).replace('{y}', y!));
};
const heightsOnDisk = () => [...disk.keys()].filter((path) => path.endsWith('.png'));
const squaresOnDisk = () => [...disk.keys()].filter((path) => /\/trips\/.*\.pbf$/.test(path));

let clock = 0;
beforeEach(() => {
  disk.clear();
  phoneFiles.onWrite = () => undefined;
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
    for (const tile of NAMES) expect(drawn(from, tile)).toBe(`town ${tile}`);
    expect(savedPiece('trip-1', 'plan')).toBe('v1');
    expect(savedPiece('trip-1', 'another plan')).toBeNull();
    // A stop added since then is not in it: with no line, the rest is still drawn.
    expect(savedMap('trip-1', [...TILES, { x: 1, y: 1, z: 12 }])).toBeNull();
    expect(lastMap('trip-1')).toEqual(from);
    expect(savedMap('trip-2', TILES)).toBeNull();
    expect(savedMap('trip-1', [])).toBeNull();
  });

  it.each([
    ['a square', /12\/2895\/1635\.pbf$/],
    ['the word that the last square was written', /whole\.json$/],
  ])('is not whole without %s', async (_, file) => {
    await keep();
    const path = [...disk.keys()].find((one) => file.test(one))!;
    expect(disk.delete(path)).toBe(true);
    expect(savedMap('trip-1', TILES)).toBeNull();
  });

  it('takes nothing half made for a map, wherever a save is cut short, and is whole at the next', async () => {
    await keep('trip-9');
    // The first square, one in the middle, the last, and the word that it is whole.
    for (const stop of [1, 11, 20, 21]) {
      let written = 0;
      phoneFiles.onWrite = (path) => {
        if (path.includes('/trips/') && (written += 1) >= stop) throw new Error('DiskFull');
      };
      expect(await keep()).toBe('failed');
      expect(lastMap('trip-1')).toBeNull();
      expect(squaresOnDisk().filter((path) => path.includes('trip-1'))).toEqual([]);
    }
    phoneFiles.onWrite = () => undefined;
    expect(await keep()).toBe('saved');
  });

  it('counts a folder left by an app that was closed in the middle for nothing, and clears it away', async () => {
    await keep('trip-9');
    const half = `${ROOT}/trips/trip-1/1900000000000/12/2890/1635.pbf`;
    disk.set(half, strToU8('half'));
    expect(lastMap('trip-1')).toBeNull();
    expect(await keep()).toBe('saved');
    expect(disk.has(half)).toBe(false);
  });

  it('puts a new piece in the place of the last only when it is whole, and leaves the map that is up its own', async () => {
    await keep('trip-1', NAMES, 'old');
    const up = savedMap('trip-1', TILES)!;
    phoneFiles.onWrite = (path) => {
      if (path.endsWith('2900/1635.pbf')) throw new Error('DiskFull');
    };
    expect(await keep('trip-1', NAMES, 'new', 'v2')).toBe('failed');
    expect(savedMap('trip-1', TILES)).toEqual(up);
    expect(savedPiece('trip-1', 'plan')).toBe('v1');
    let seen: unknown = null;
    phoneFiles.onWrite = (path) => {
      if (path.endsWith('2909/1635.pbf')) seen = savedMap('trip-1', TILES);
    };
    expect(await keep('trip-1', NAMES, 'new', 'v2')).toBe('saved');
    // Until the last square was there, the old one was the map.
    expect(seen).toEqual(up);
    expect(drawn(savedMap('trip-1', TILES), NAMES[0]!)).toBe(`new ${NAMES[0]}`);
    expect(savedPiece('trip-1', 'plan')).toBe('v2');
    expect(drawn(up, NAMES[0]!)).toBe(`old ${NAMES[0]}`);
  });

  it('refuses a piece with a square missing, one of another kind, and one that is no piece', async () => {
    expect(await savePiece('trip-1', NAMES, name(), async () => pieceOf(NAMES.slice(1)))).toBe('broken');
    expect(await savePiece('trip-1', NAMES, name(), async () => pieceOf(NAMES, 'town', 2))).toBe('unknown');
    expect(await savePiece('trip-1', NAMES, name(), async () => strToU8('<html>Sign in</html>'))).toBe('broken');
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
    disk.set('file:///home/tmp/MLRNStyleJSON/1.json', strToU8('{}'));
    deleteSavedMaps();
    expect([...disk.keys()]).toEqual([]);
    // And what MapLibre keeps of the maps it showed.
    expect(mockForget).toHaveBeenCalled();
    disk.set('file:///home/tmp/MLRNStyleJSON/2.json', strToU8('{}'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect([...disk.keys()]).toEqual([]);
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
    phoneFiles.onWrite = (path) => {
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
    expect([...disk.keys()]).toEqual([]);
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
    disk.set(`${ROOT}/late`, strToU8('last person'));
    letGo();
    expect(await saved).toBe('saved');
    expect(await lastOne).toBe('failed');
    expect(last).not.toHaveBeenCalled();
    expect(disk.has(`${ROOT}/late`)).toBe(false);
    expect(drawn(savedMap('trip-1', TILES), NAMES[0]!)).toBe(`theirs ${NAMES[0]}`);
  });

  it('finds the piece of a plan that was gone back to, and keeps that one when older ones are cleared away', async () => {
    const longer = [...NAMES, '12/1/1'];
    await keep('trip-1', NAMES, 'first');
    await savePiece('trip-1', longer, name('v1', 'longer'), async () => pieceOf(longer, 'second'));
    expect([savedPiece('trip-1', 'plan'), savedPiece('trip-1', 'longer')]).toEqual(['v1', 'v1']);
    choosePiece('trip-1', 'plan');
    expect(drawn(lastMap('trip-1'), NAMES[0]!)).toBe(`first ${NAMES[0]}`);
    // The next start of the app, and its first save.
    await jest.isolateModulesAsync(async () => {
      const next = jest.requireActual<typeof SavedMaps>('./saved-map');
      jest.requireMock<typeof PhoneFiles>('expo-file-system').phoneFiles.disk = disk;
      expect(await next.savePiece('trip-2', NAMES, name(), async () => pieceOf(NAMES))).toBe('saved');
    });
    expect([savedPiece('trip-1', 'plan'), savedPiece('trip-1', 'longer')]).toEqual(['v1', null]);
    expect(savedMap('trip-1', TILES)).not.toBeNull();
  });

  it('never lets go of a trip under way, saved longest ago or not', async () => {
    const save = (trip: string) => savePiece(trip, NAMES, name(), async () => pieceOf(NAMES), () => ['a']);
    for (const trip of ['a', 'b', 'c', 'd', 'e']) expect(await save(trip)).toBe('saved');
    expect(['a', 'b', 'c', 'd', 'e'].filter((trip) => savedMap(trip, TILES))).toEqual(['a', 'd', 'e']);
  });

  it('keeps what the server’s answers have taught until a sign-out', async () => {
    expect(pieceNotes()).toEqual({ broken: [], rest: 0, unread: [] });
    notePiece({ rest: 5 });
    notePiece({ unread: ['1 k v'] });
    await keep();
    expect(pieceNotes()).toEqual({ broken: [], rest: 5, unread: ['1 k v'] });
    deleteSavedMaps();
    expect(pieceNotes()).toEqual({ broken: [], rest: 0, unread: [] });
  });

  it('has the heights for its hills beside its squares, as they came', async () => {
    expect(await keepHilly()).toBe('saved');
    const from = savedMap('trip-1', TILES)!;
    for (const [tile, png] of Object.entries(HEIGHTS)) expect(height(from, tile)).toEqual(png);
    // One the source did not have is only not there.
    expect(height(from, '12/2891/1635')).toBeUndefined();
    expect(lastMap('trip-1')).toEqual(from);
  });

  it('is as whole without heights, and says that it has none', async () => {
    expect(await keep()).toBe('saved');
    expect(savedMap('trip-1', TILES)).not.toBeNull();
    expect(savedMap('trip-1', TILES)).not.toHaveProperty('hills');
    // Each of them no picture: flat, and saved.
    expect(await savePiece('trip-2', NAMES, name(), async () => pieceOf(NAMES, 'town', 1, { '11/1446/817': strToU8('AccessDenied') }))).toBe('saved');
    expect(savedMap('trip-2', TILES)).not.toHaveProperty('hills');
    expect(heightsOnDisk()).toEqual([]);
  });

  it('has its hills drawn from the phone and nowhere else, and none where it has no heights', async () => {
    await keepHilly('trip-1');
    await keep('trip-2');
    const [hilly, flat] = [savedMap('trip-1', TILES)!, savedMap('trip-2', TILES)!];
    expect(hillsOf(customerTheme.color, hilly)!.source.tiles).toEqual([hilly.hills]);
    expect(hilly.hills).toMatch(/^file:/);
    expect(hillsOf(customerTheme.color, flat)).toBeNull();
  });

  it('stays whole when a height is lost', async () => {
    await keepHilly();
    for (const path of heightsOnDisk()) disk.delete(path);
    expect(savedMap('trip-1', TILES)).not.toBeNull();
    expect(savedPiece('trip-1', 'plan')).toBe('v1');
  });

  it('takes none of the heights when one cannot be written, and leaves the map that is up its own', async () => {
    await keep();
    const up = savedMap('trip-1', TILES);
    phoneFiles.onWrite = (path) => {
      if (path.endsWith('11/1446/817.png')) throw new Error('DiskFull');
    };
    expect(await keepHilly('trip-1', 'v2')).toBe('failed');
    expect(heightsOnDisk()).toEqual([]);
    expect(savedMap('trip-1', TILES)).toEqual(up);
  });

  it('lets the heights go with their trip, and at a sign-out, also one that finds them being written', async () => {
    await keepHilly('a');
    for (const trip of ['b', 'c', 'd']) await keep(trip);
    expect(heightsOnDisk()).toEqual([]);
    await keepHilly('a');
    expect(heightsOnDisk()).toHaveLength(2);
    phoneFiles.onWrite = (path) => {
      if (path.includes('/trips/e/') && path.endsWith('.png')) deleteSavedMaps();
    };
    expect(await keepHilly('e')).toBe('failed');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect([...disk.keys()]).toEqual([]);
  });

  it('has a small file write no more than was asked for, and no piece more than its limit', async () => {
    let written = 0;
    const count = () => [...disk].reduce((sum, [path, { length }]) => sum + (path.includes('/trips/') ? length : 0), 0);
    // Thousands of names for one height, and for one square.
    const names = Array.from({ length: 2000 }, (_, y) => `12/9/${y}`);
    const large = heightOf('x'.repeat(200_000));
    expect(await savePiece('trip-1', NAMES, name(), async () => pieceOf([...NAMES, ...names], 'town', 1, Object.fromEntries(names.slice(0, 50).map((one) => [one, large]))))).toBe('saved');
    expect(count()).toBeLessThan(10_000);
    // All of them asked for, each a square that is nearly nothing in the file, and 7 MB on the phone.
    const swell = gzipSync(new Uint8Array(7_000_000));
    const index = strToU8(JSON.stringify({ tiles: NAMES.map((one) => [one, 0, swell.length]), v: 1 }));
    const file = new Uint8Array(4 + index.length + swell.length);
    new DataView(file.buffer).setUint32(0, index.length, true);
    file.set(index, 4);
    file.set(swell, 4 + index.length);
    disk.clear();
    phoneFiles.onWrite = (path) => {
      if (path.endsWith('.pbf')) written += 1;
    };
    expect(await savePiece('trip-1', NAMES, name(), async () => file)).toBe('broken');
    expect(written).toBe(0);
    expect(squaresOnDisk()).toEqual([]);
    // It packs and unpacks tens of MB, which a busy machine takes seconds for.
  }, 20_000);

  it('clears away the letters an earlier version of the app left, at its first save', async () => {
    await jest.isolateModulesAsync(async () => {
      const next = jest.requireActual<typeof SavedMaps>('./saved-map');
      const phone = jest.requireMock<typeof PhoneFiles>('expo-file-system').phoneFiles;
      phone.disk.set(`${ROOT}/letters/Noto Sans Bold/0-255.pbf`, strToU8('letters'));
      expect(await next.savePiece('trip-1', NAMES, name(), async () => pieceOf(NAMES))).toBe('saved');
      expect([...phone.disk.keys()].filter((path) => path.includes('/letters/'))).toEqual([]);
      expect(next.savedMap('trip-1', TILES)).not.toBeNull();
    });
  });

  describe('and the iCloud backup', () => {
    const FOLDER = '/app/saved-map';
    beforeEach(() => {
      mockLeftOut.length = 0;
      mockRefuses = false;
    });

    it('is left out of it before there is a file, and again after a sign-out, which takes the flag with the folder', async () => {
      expect(await keep()).toBe('saved');
      expect(mockLeftOut).toEqual([{ files: 0, path: FOLDER }]);
      deleteSavedMaps();
      expect(await keep()).toBe('saved');
      expect(mockLeftOut).toEqual([{ files: 0, path: FOLDER }, { files: 0, path: FOLDER }]);
    });

    it('is left out of it at the start of the app, when an earlier one saved it, and with none nothing is asked', async () => {
      finishWipe();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(mockLeftOut).toEqual([]);
      disk.set(`${ROOT}/trips/trip-1/1700000000000/whole.json`, strToU8('{}'));
      finishWipe();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(mockLeftOut).toEqual([{ files: 1, path: FOLDER }]);
    });

    it('is saved all the same when the phone refuses, and nothing is asked of Android', async () => {
      mockRefuses = true;
      expect(await keep()).toBe('saved');
      mockRefuses = false;
      const os = jest.replaceProperty(Platform, 'OS', 'android');
      expect(await keep('trip-2')).toBe('saved');
      os.restore();
      expect(mockLeftOut).toEqual([]);
    });
  });
});
