import { act, renderHook } from '@testing-library/react-native';

import { MAP_FONTS } from './style';

const { readFileSync } = jest.requireActual<{ readFileSync: (path: string) => Uint8Array }>('node:fs');

/** Path → what is in it. */
const mockDisk = new Map<string, string | Uint8Array>();
let mockHash = 'v1';
let mockFull = (_path: string) => false;
const mockZip = () => new Uint8Array(readFileSync(`${process.cwd()}/assets/map-letters.zip`));
jest.mock('expo-asset', () => ({ Asset: { fromModule: () => ({ downloadAsync: async () => ({ localUri: 'file:///app/letters.zip' }), get hash() { return mockHash; } }) } }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('expo-file-system', () => {
  const join = (parts: unknown[]) => parts.map((part) => (typeof part === 'string' ? part : (part as { uri: string }).uri).replace(/\/$/, '')).join('/');
  class File {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(parts);
    }
    get exists() {
      return mockDisk.has(this.uri);
    }
    async bytes() {
      return mockZip();
    }
    async write(content: string | Uint8Array) {
      if (mockFull(this.uri)) throw new Error('NoSpace');
      mockDisk.set(this.uri, content);
    }
  }
  class Directory {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = `${join(parts)}/`;
    }
    get name() {
      return this.uri.slice(0, -1).split('/').at(-1)!;
    }
    create() {}
    delete() {
      for (const path of [...mockDisk.keys()]) if (path.startsWith(this.uri)) mockDisk.delete(path);
    }
    list() {
      return [...new Set([...mockDisk.keys()].filter((path) => path.startsWith(this.uri)).map((path) => path.slice(this.uri.length).split('/')[0]!))].map((name) => new Directory(this, name));
    }
  }
  return { Directory, File, Paths: { document: { uri: 'file:///docs/' } } };
});

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 50))));
/** What the hook said, from its first answer on. */
let said: (string | null | undefined)[] = [];
/** As a new start of the app: the module, and all it remembers, anew. */
function start() {
  said = [];
  let hook!: () => string | null | undefined;
  jest.isolateModules(() => {
    // The test's own React: the hook must not have another.
    jest.doMock('react', () => mockReact);
    hook = (jest.requireActual('./letters') as { useLetters: typeof hook }).useLetters;
  });
  return renderHook(() => {
    const now = hook();
    said.push(now);
    return now;
  });
}
const mockReact = jest.requireActual('react');
const ADDRESS = (version: string) => `file:///docs/map-letters/${version}/{fontstack}/{range}.pbf`;
const text = (content: string | Uint8Array) => (typeof content === 'string' ? content : String.fromCharCode(...content));

beforeEach(() => {
  mockDisk.clear();
  mockHash = 'v1';
  mockFull = () => false;
});

it('lays out a file for every letter there is, before it says where they are', async () => {
  const { result } = await start();
  expect(said[0]).toBeUndefined();
  await settle();
  expect(result.current).toBe(ADDRESS('v1'));
  for (const font of MAP_FONTS) {
    for (let from = 0; from < 65536; from += 256) {
      const range = `${from}-${from + 255}`;
      const file = mockDisk.get(`file:///docs/map-letters/v1/${font}/${range}.pbf`)!;
      // The font and the range stand in the file itself.
      expect(text(file.slice(0, 80))).toContain(font);
      expect(text(file.slice(0, 80))).toContain(range);
      if ([0, 256, 7680, 8192].includes(from)) expect(file.length).toBeGreaterThan(10_000);
      else expect(file.length).toBeLessThan(60);
    }
  }
});

it('is there at once ever after', async () => {
  await start();
  await settle();
  await start();
  expect(said[0]).toBe(ADDRESS('v1'));
});

it('takes letters cut short for none, and lays them out anew', async () => {
  await start();
  await settle();
  mockDisk.delete('file:///docs/map-letters/v1/all-there');
  const { result } = await start();
  expect(said[0]).toBeUndefined();
  await settle();
  expect(result.current).toBe(ADDRESS('v1'));
});

it('lays out the letters of a new version of the app, and takes the old away', async () => {
  await start();
  await settle();
  mockHash = 'v2';
  const { result } = await start();
  expect(said[0]).toBeUndefined();
  await settle();
  expect(result.current).toBe(ADDRESS('v2'));
  expect([...mockDisk.keys()].some((path) => path.includes('/v1/'))).toBe(false);
});

it('says so when they cannot be laid out, and tries again with the next map', async () => {
  mockFull = (path) => path.includes('8192-8447');
  const first = await start();
  await settle();
  expect(first.result.current).toBeNull();
  mockFull = () => false;
  const { result } = await start();
  await settle();
  expect(result.current).toBe(ADDRESS('v1'));
});
