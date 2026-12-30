import { act, renderHook } from '@testing-library/react-native';
import { unzipSync } from 'fflate';

import { GREEK_ALONE, MAP_FONTS } from './style';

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
      if ([0, 256, 512, 768, 1024, 7680, 8192, 8448, 12288, 65280].includes(from)) expect(file.length).toBeGreaterThan(100);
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

/** Beyond plain ASCII, every letter of the names the map would write (towns, sights, waters; 16262 of them) in the squares round each place, 27 December 2026. */
const WRITTEN = {
  Srinagar: '',
  Leh: '',
  Jaipur: '',
  Varanasi: '',
  Kochi: '',
  Goa: 'ãç',
  Delhi: '’',
  Amritsar: '',
  Kathmandu: 'êöüā’',
  Colombo: '',
  Dubai: 'āī’',
  Baku: 'ÇÜçöüğİıŞşƏə’№',
  Ganja: 'ÇÜçöüğİıŞşƏə',
  Tbilisi: 'çöğə',
  Bucharest: 'âéîăşţȘșȚț“”„',
  Istanbul: '°ÇÖÜâçöüĞğİıŞş–—',
  Hanoi: 'ÁÂÍÔÝàáâãèéêìíòóôõùúýăĐđĩũơƯư\u0300\u0303\u0309ạẢảấầẩẫậắằặẻếềểễệỉịọỏỐốồổỗộớờởợụủứừửữựỳỵỷỹ’',
  Bangkok: '',
  Bali: '',
  Tashkent: 'äñöğışАСаеийклмнопя—‘“”№',
  Kyoto: 'Ōōū№・',
  Honolulu: 'Āāēīʻ–‘',
  Prague: '´ÚáéíúýČčĎďěňŘřŠšťůŽž–',
  Reykjavik: 'ÁÍÓÚÞáæíðóöøúýþ’',
  Cairo: 'ÉâîāŞū',
  Seoul: '’',
};

/** The Cyrillic and Greek letters in names the squares call English or Latin, round 56 places (176,228 names of every kind), 27 December 2026. */
const MIXED_IN = {
  Almaty: 'БЖЗИКМНОПРТЦабдезийклмнорстуфцшыя',
  Astana: 'ОУабвгеийклмопрстцыьә',
  Athens: 'ΑΒΕΗΙ',
  Baku: 'АМТабгдежзиклмнопрстыә',
  Belgrade: 'а',
  Bishkek: 'КОТабгежкпр',
  Corfu: 'ΕΙΚ',
  Dushanbe: 'ЁАБВГДЖМПРСТабвгдежзийклмнопрстуфхчшыьэҷ',
  Grozny: 'аекф',
  Heraklion: 'ΕΙ',
  Istanbul: 'ВДНОСТЦабвдежийклмнопрстуцыья',
  Kathmandu: 'БГКМСабвгдезийклмнорстушыя',
  Kazan: 'с',
  Khujand: 'МНРСШавгезийклмнортуъыь',
  Kyiv: 'АБВДЕКЛНПСУЦШЭабвдежзиклнопрстуфхчяі',
  Limassol: 'ΓΙΚΣΤάαγειλμνοπρσυό',
  Lviv: 'ВПСавдезийлмнопрстухцьяєі',
  Minsk: 'ІАБВДКМСУЯабвгдезклмнопрстуцчшыьэяёіў',
  Moscow: 'с',
  Rhodes: 'ΑΕΙΟΡ',
  Samarkand: 'АСШабеиклмнопрстфхшы',
  Skopje: 'ЈЕСабвезилморст',
  Sofia: 'ГДЕИКНОПабвгеиклнорстуфчщ',
  Tashkent: 'АБВГДЕЗКЛМНОПРСТУФХШЭЯабвгдежзийклмнопрстуфхцчшыья',
  Tbilisi: 'Те',
  Thessaloniki: 'ΑΒΕΙΤο',
  Turkistan: 'АФЯавгеиклмнорстуфхьяіҚ',
  Ulaanbaatar: 'БДИКМНПСФХЦЭабвгдежзийклмнопрстуфхцшыьэяҮүө',
  Varanasi: 'ийкрсу',
};

/** The letters a file has something to draw for, or room to leave (a space): of a protocol buffer, field 1 holds the font, in it each field 3 a letter, and in that field 1 its number. */
function lettersIn(file: Uint8Array) {
  const found = new Set<string>();
  const walk = (from: number, to: number, depth: number) => {
    let spot = from;
    const number = () => {
      let [value, shift] = [0, 1];
      for (;;) {
        const byte = file[spot++]!;
        value += (byte & 127) * shift;
        shift *= 128;
        if (byte < 128) return value;
      }
    };
    while (spot < to) {
      const tag = number();
      const value = number();
      if (depth === 2 && tag >> 3 === 1) found.add(String.fromCodePoint(value));
      if ((tag & 7) !== 2) continue;
      if ((depth === 0 && tag >> 3 === 1) || (depth === 1 && tag >> 3 === 3)) walk(spot, spot + value, depth + 1);
      spot += value;
    }
  };
  walk(0, file.length, 0);
  return found;
}

describe('no name is written with a hole in it', () => {
  const files = unzipSync(mockZip());
  const carried = Object.fromEntries(MAP_FONTS.map((font) => [font, new Set(Object.keys(files).filter((name) => name.startsWith(`${font}/`)).flatMap((name) => [...lettersIn(files[name]!)]))]));

  it.each(MAP_FONTS)('%s has every letter that names have in 26 places from Srinagar to Honolulu', (font) => {
    const holes = Object.entries(WRITTEN).flatMap(([place, letters]) => [...letters].filter((letter) => !carried[font]!.has(letter)).map((letter) => `${place} ${letter}`));
    expect(holes).toEqual([]);
    for (const name of ['Srinagar', 'Lənkəran', 'Gǝncǝ', 'Əmircan', 'București', 'Ploiești', 'Oʻahu', 'Đà Nẵng', 'Tōkyō', 'Ḩaḑramawt', 'ＫＰＭＧ', '№ 45']) expect([...name].filter((letter) => !carried[font]!.has(letter))).toEqual([]);
  });

  it.each(MAP_FONTS)('%s has all Cyrillic there is in its files, and the Greek of every name that is not left out whole', (font) => {
    const holes = Object.entries(MIXED_IN).flatMap(([place, letters]) => [...letters].filter((letter) => !carried[font]!.has(letter) && !GREEK_ALONE.includes(letter)).map((letter) => `${place} ${letter}`));
    expect(holes).toEqual([]);
    const cyrillic = Array.from({ length: 256 }, (_, more) => String.fromCodePoint(1024 + more)).filter((letter) => /\p{L}/u.test(letter));
    expect(cyrillic.filter((letter) => !carried[font]!.has(letter))).toEqual([]);
    const greek = Array.from({ length: 144 }, (_, more) => String.fromCodePoint(880 + more)).filter((letter) => /[Α-ώ]/u.test(letter) && /\p{L}/u.test(letter));
    expect(greek.filter((letter) => !carried[font]!.has(letter) && !GREEK_ALONE.includes(letter))).toEqual([]);
    for (const name of ['Элба төв', 'Үр минь', 'Toҷikkristal', 'АҚ', 'DΕΙ blue', 'Ta Κokopia']) expect([...name].filter((letter) => !carried[font]!.has(letter))).toEqual([]);
  });

  it.each(MAP_FONTS)('%s has a like letter for every Latin one there is in its files, seen or not', (font) => {
    const ranges = [[0, 768], [7680, 7936], [65280, 65536]] as const;
    const latin = ranges.flatMap(([from, to]) => Array.from({ length: to - from }, (_, more) => String.fromCodePoint(from + more))).filter((letter) => /\p{Script=Latin}/u.test(letter));
    expect(latin.length).toBeGreaterThan(800);
    expect(latin.filter((letter) => !carried[font]!.has(letter))).toEqual([]);
  });

  it('lays out each file the app carries as it is, not an empty one in its place', async () => {
    await start();
    await settle();
    for (const [name, file] of Object.entries(files)) expect(mockDisk.get(`file:///docs/map-letters/v1/${name}`)).toHaveLength(file.length);
    expect(Object.keys(files)).toHaveLength(20);
  });
});
