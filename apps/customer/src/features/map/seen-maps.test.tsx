import { act, render, screen } from '@testing-library/react-native';
import * as React from 'react';

/** A phone's files, which outlive the app: path → what is in it. */
const mockDisk = new Map<string, string>();
/** MapLibre's own store of the squares it has shown: whose they are. */
let mockSquares: string[] = [];
/** What happened, in order. */
const mockDid: string[] = [];
let mockBuilt = true;
let mockReset: () => Promise<void>;
/** How often the library was loaded since the app started. */
let mockLoaded = 0;
let mockUp = 0;

jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('./map-built', () => ({
  get MAP_BUILT() {
    return mockBuilt;
  },
}));
jest.mock('@maplibre/maplibre-react-native', () => {
  mockLoaded += 1;
  return {
    OfflineManager: {
      clearAmbientCache: async () => void mockDid.push('emptied'),
      resetDatabase: () => {
        mockDid.push(`reset with ${mockUp} up`);
        return mockReset();
      },
    },
  };
});
jest.mock('@/components/map/stop-map', () => ({
  __esModule: true,
  default: function StopMap() {
    const { createElement, useEffect } = jest.requireMock<typeof React>('react');
    useEffect(() => {
      mockUp += 1;
      return () => void (mockUp -= 1);
    }, []);
    return createElement('stop-map', { testID: 'stop-map' });
  },
}));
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
    delete() {
      mockDisk.delete(this.uri);
    }
    textSync() {
      return mockDisk.get(this.uri)!;
    }
    writeSync(text: string) {
      mockDisk.set(this.uri, text);
    }
  }
  return { Directory, File, Paths: { document: { parentDirectory: { uri: 'file:///home/' }, uri: 'file:///app/' } } };
});

const MARK = 'file:///app/map-wipe-due';
const SAVED = 'file:///app/saved-map/trips/bali/12/1/1.pbf';
const PROPS = { at: null, from: null, stops: [], view: { lat: 1, lng: 1, zoom: 12 } };

/** The app from its start, as `session.tsx` starts it: only the phone's files are left of the last run. */
function start() {
  jest.resetModules();
  // Jest cannot follow the import() of the map's code: it is read as the map is drawn all the same.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  jest.doMock('react', () => ({ ...React, lazy: () => (props: object) => React.createElement(require('@/components/map/stop-map').default, props) }));
  mockLoaded = 0;
  mockUp = 0;
  mockDid.length = 0;
  /* eslint-disable @typescript-eslint/no-require-imports -- each start reads the app's code anew */
  const saved = require('./saved-map') as typeof import('./saved-map');
  const { mapUp } = require('./seen-maps') as typeof import('./seen-maps');
  const { LazyMap } = require('@/components/map/lazy-map') as typeof import('@/components/map/lazy-map');
  /* eslint-enable @typescript-eslint/no-require-imports */
  saved.finishWipe();
  return { ...saved, LazyMap, mapUp };
}
const wait = (ms = 0) => act(async () => new Promise<void>((resolve) => setTimeout(resolve, ms)));
/** Longer than a map that was let go of is waited for. */
const LONG = 700;
const theMap = () => screen.queryByTestId('stop-map');

beforeEach(() => {
  mockDisk.clear();
  mockDisk.set(SAVED, 'square');
  mockSquares = ['last person'];
  mockBuilt = true;
  mockReset = async () => void (mockSquares = []);
});

describe('signing out', () => {
  it('leaves nothing, and does not make anyone wait, with no map seen; a map opened after it is drawn', async () => {
    const app = start();
    app.wipeDue();
    expect(app.deleteSavedMaps()).toBeUndefined();
    await wait();
    expect(mockSquares).toEqual([]);
    expect([...mockDisk.keys()]).toEqual([]);
    await render(<app.LazyMap {...PROPS} />);
    await wait();
    expect(theMap()).not.toBeNull();
    expect(mockLoaded).toBe(1);
  });

  it('takes the map from the screen first, and only then what it was drawn from', async () => {
    const app = start();
    await render(<app.LazyMap {...PROPS} />);
    await wait();
    expect(mockUp).toBe(1);
    await act(async () => void app.wipeDue());
    expect(theMap()).toBeNull();
    await act(async () => app.deleteSavedMaps());
    // The phone's own view of it goes a moment later than React's.
    expect(mockDid).toEqual([]);
    await wait(LONG);
    expect(mockDid).toEqual(['reset with 0 up']);
    expect(mockSquares).toEqual([]);
    expect(theMap()).not.toBeNull();
  });

  it('waits for a map that is slow to go', async () => {
    const app = start();
    const down = app.mapUp();
    app.wipeDue();
    app.deleteSavedMaps();
    await wait(LONG);
    expect(mockDid).toEqual([]);
    down();
    await wait(LONG);
    expect(mockSquares).toEqual([]);
  });

  it('clears the store once more at the next start, where there had been a map: it may have written after the reset', async () => {
    const app = start();
    const { unmount } = await render(<app.LazyMap {...PROPS} />);
    await wait();
    await unmount();
    app.wipeDue();
    app.deleteSavedMaps();
    await wait(LONG);
    mockSquares = ['last person, late'];
    // The next person's own copy stays.
    mockDisk.set(SAVED, 'next person');
    start();
    await wait();
    expect(mockSquares).toEqual([]);
    expect([...mockDisk]).toEqual([[SAVED, 'next person']]);
  });
});

describe('a wipe that was not finished', () => {
  it('is done at the next start, before any map, when the phone refused it', async () => {
    mockReset = async () => {
      throw new Error('database is locked');
    };
    const app = start();
    app.wipeDue();
    expect(() => app.deleteSavedMaps()).not.toThrow();
    await wait();
    expect(mockDid).toEqual(['reset with 0 up', 'emptied']);
    // The next person sees none meanwhile; a map that is wanted has it tried again.
    const { unmount } = await render(<app.LazyMap {...PROPS} />);
    await wait();
    expect(theMap()).toBeNull();
    expect(mockDid).toHaveLength(4);
    await unmount();

    let done = () => undefined as void;
    mockReset = () => new Promise<void>((resolve) => (done = () => resolve(void (mockSquares = []))));
    const again = start();
    await render(<again.LazyMap {...PROPS} />);
    await wait();
    expect(theMap()).toBeNull();
    await act(async () => done());
    expect(mockSquares).toEqual([]);
    expect(theMap()).not.toBeNull();
  });

  it('is done at the next start when the app was closed before anything was deleted', async () => {
    start().wipeDue();
    expect(mockDisk.has(SAVED)).toBe(true);
    start();
    await wait();
    expect(mockSquares).toEqual([]);
    expect([...mockDisk.keys()]).toEqual([]);
  });

  it('is done at the next start when the app was closed while the store was being cleared, or its mark was cut short', async () => {
    mockReset = () => new Promise(() => undefined);
    const app = start();
    app.wipeDue();
    app.deleteSavedMaps();
    await wait();
    expect(mockDisk.get(MARK)).toBe('store');
    mockDisk.set(MARK, '');
    mockReset = async () => void (mockSquares = []);
    start();
    await wait();
    expect(mockSquares).toEqual([]);
    expect([...mockDisk.keys()]).toEqual([]);
  });

  it('is not taken for done by the end of one before it', async () => {
    const ends: (() => void)[] = [];
    mockReset = () => new Promise<void>((resolve) => ends.push(resolve));
    const app = start();
    app.wipeDue();
    app.deleteSavedMaps();
    await wait();
    app.wipeDue();
    app.deleteSavedMaps();
    ends[0]!();
    await wait();
    expect(ends).toHaveLength(2);
    expect(mockDisk.has(MARK)).toBe(true);
    ends[1]!();
    await wait();
    expect(mockDisk.has(MARK)).toBe(false);
  });
});

it('is no reason to load the code of the map at a start with nothing left to delete', async () => {
  start();
  await wait();
  expect(mockLoaded).toBe(0);
  expect(mockSquares).toEqual(['last person']);
  expect([...mockDisk.keys()]).toEqual([SAVED]);
});

it('asks nothing of a build without the map in it', async () => {
  mockBuilt = false;
  const app = start();
  app.wipeDue();
  app.deleteSavedMaps();
  await wait();
  expect(mockLoaded).toBe(0);
  expect([...mockDisk.keys()]).toEqual([]);
});

it('is loaded by an import alone, and only where it is drawn and where it is wiped', () => {
  const { readdirSync, readFileSync } = jest.requireActual<{ readdirSync: (path: string, options: { recursive: true }) => string[]; readFileSync: (path: string, encoding: 'utf8') => string }>('node:fs');
  const code = readdirSync('src', { recursive: true }).filter((path) => /(?<!\.test)\.tsx?$/.test(path)).map((path) => ({ path: path.replaceAll('\\', '/'), text: readFileSync(`src/${path}`, 'utf8') }));
  expect(code.filter(({ text }) => /(require|import)\(\s*'@maplibre\/maplibre-react-native/.test(text)).map(({ path }) => path)).toEqual([]);
  expect(code.filter(({ text }) => /^(import|export)(?! type)[^;]*from '@maplibre\/maplibre-react-native/m.test(text)).map(({ path }) => path).sort()).toEqual(['components/map/stop-map.tsx', 'features/map/map-store.ts']);
});
