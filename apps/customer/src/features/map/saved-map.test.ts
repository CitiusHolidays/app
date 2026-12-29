import type { Tile } from './camera';
import { deleteSavedMaps, savedMap } from './saved-map';
import { MAP_FONTS } from './style';

const mockForget = jest.fn();
jest.mock('./seen-maps', () => ({ filesGone: jest.fn(), forgetSeenMaps: () => mockForget(), mapsDown: async () => undefined, wipeDue: () => 1, wipeLeft: () => ({ files: false, store: false }) }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
/** A phone's files: path → how many bytes. */
const mockDisk = new Map<string, number>();
jest.mock('expo-file-system', () => {
  const join = (parts: unknown[]) => parts.map((part) => (typeof part === 'string' ? part : (part as { uri: string }).uri).replace(/\/$/, '')).join('/');
  class Directory {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = `${join(parts)}/`;
    }
    get exists() {
      return [...mockDisk.keys()].some((path) => path.startsWith(this.uri));
    }
    delete() {
      for (const path of [...mockDisk.keys()]) if (path.startsWith(this.uri)) mockDisk.delete(path);
    }
  }
  class File {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(parts);
    }
    get exists() {
      return mockDisk.has(this.uri);
    }
  }
  return { Directory, File, Paths: { document: { parentDirectory: { uri: 'file:///home/' }, uri: 'file:///app/' } } };
});

const TILES: Tile[] = Array.from({ length: 20 }, (_, index) => ({ x: 2890 + index, y: 1635, z: 12 }));

beforeEach(() => mockDisk.clear());

/** A trip's folder as it is when all of it has come. */
function put(tripId: string, tiles: readonly Tile[] = TILES) {
  for (const { x, y, z } of tiles) mockDisk.set(`file:///app/saved-map/trips/${tripId}/${z}/${x}/${y}.pbf`, 1000);
  for (const font of MAP_FONTS) for (const range of ['0-255', '256-511', '7680-7935', '8192-8447']) mockDisk.set(`file:///app/saved-map/letters/${font}/${range}.pbf`, 1000);
  mockDisk.set('file:///app/saved-map/letters/all-there', 3);
}

describe('the map kept on the phone', () => {
  it('is there once every file is, and is read from the phone', () => {
    expect(savedMap('trip-1', TILES)).toBeNull();
    put('trip-1');
    expect(savedMap('trip-1', TILES)).toEqual({ letters: 'file:///app/saved-map/letters/{fontstack}/{range}.pbf', tiles: 'file:///app/saved-map/trips/trip-1/{z}/{x}/{y}.pbf' });
    // A stop added since then is not in it.
    expect(savedMap('trip-1', [...TILES, { x: 1, y: 1, z: 12 }])).toBeNull();
    expect(savedMap('trip-2', TILES)).toBeNull();
    expect(savedMap('trip-1', [])).toBeNull();
  });

  it.each([
    ['a square', 'trips/trip-1/12/2895/1635.pbf'],
    ['a file of letters', 'letters/Noto Sans Bold/256-511.pbf'],
    ['the word that there is a file for every letter', 'letters/all-there'],
  ])('is not whole without %s', (_, file) => {
    put('trip-1');
    expect(mockDisk.delete(`file:///app/saved-map/${file}`)).toBe(true);
    expect(savedMap('trip-1', TILES)).toBeNull();
  });

  it('is fetched by nothing in the app', () => {
    const { readdirSync, readFileSync } = jest.requireActual<{ readdirSync: (path: string, options: { recursive: true }) => string[]; readFileSync: (path: string, encoding: 'utf8') => string }>('node:fs');
    const code = readdirSync('src', { recursive: true }).filter((path) => /(?<!\.test)\.tsx?$/.test(path)).map((path) => ({ path: path.replaceAll('\\', '/'), text: readFileSync(`src/${path}`, 'utf8') }));
    expect(code.length).toBeGreaterThan(200);
    // The map asks for what it shows (`style.ts`); one question is whether that server answers (`maps-answer.ts`).
    expect(code.filter(({ text }) => /openfreemap\.org\/|\b(?:TILES|LETTERS)_URL\b/.test(text)).map(({ path }) => path).sort()).toEqual(['features/map/maps-answer.ts', 'features/map/style.ts']);
    expect(code.filter(({ text }) => /downloadFileAsync|createDownloadTask|OfflineManager\.createPack/.test(text)).map(({ path }) => path)).toEqual([]);
  });

  it('never fails a sign-out, whatever the phone says to deleting it', () => {
    put('trip-1');
    const { Directory } = jest.requireMock<{ Directory: { prototype: { delete: () => void } } }>('expo-file-system');
    const refuse = jest.spyOn(Directory.prototype, 'delete').mockImplementation(() => {
      throw new Error('UnableToDelete');
    });
    expect(() => deleteSavedMaps()).not.toThrow();
    refuse.mockRestore();
  });

  it('is gone after signing out, every trip of it, and what came while the last map was still going', async () => {
    put('trip-1');
    put('trip-2');
    mockDisk.set('file:///home/tmp/MLRNStyleJSON/1.json', 10);
    deleteSavedMaps();
    expect([...mockDisk.keys()]).toEqual([]);
    // And what MapLibre keeps of the maps it showed.
    expect(mockForget).toHaveBeenCalled();
    mockDisk.set('file:///home/tmp/MLRNStyleJSON/2.json', 10);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect([...mockDisk.keys()]).toEqual([]);
  });
});
