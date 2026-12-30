import { families } from '@citius/ui';
import { FAMILY_NOTICES, OFL_TEXT } from '@citius/ui/src/licences';

import { MAP_FONTS } from '@/features/map/style';

import { CUSTOMER_FONT_NOTICES, FONT_USE, MAP_NOTICES, MIT_TEXT } from './notices';

// Node's file reading, for this test alone: the app's own types leave Node out. Jest runs in the app's folder.
const { readFileSync } = jest.requireActual<{ readFileSync: (path: string, encoding: 'utf8') => string }>('node:fs');
const read = (path: string) => readFileSync(`${process.cwd()}/../../${path}`, 'utf8');
/** The words alone: line breaks, indents and rules of dashes drop out. */
const words = (text: string) => text.replace(/^\s*-{5,}\s*$/gm, '').replace(/\s+/g, ' ').trim();

/** Each OFL face's licence file, as shipped in its package. */
const LICENCE_FILES: Record<string, string> = Object.fromEntries(Object.values(families).map(({ licence, name }) => [name, licence]));

const OFL = CUSTOMER_FONT_NOTICES.filter((notice) => notice.licence === 'OFL-1.1');

describe('the customer app’s font notices', () => {
  it('has a notice for every font the app embeds, and no other', () => {
    const appJson = JSON.parse(read('apps/customer/app.json')) as { expo: { plugins: unknown[] } };
    const plugin = appJson.expo.plugins.find((entry) => Array.isArray(entry) && entry[0] === 'expo-font') as [string, { android: { fonts: { fontFamily: string }[] } }];
    const embedded = plugin[1].android.fonts.map((font) => Object.values(families).find((entry) => entry.family === font.fontFamily)!.name);
    expect(embedded.sort()).toEqual(OFL.map((notice) => notice.name).sort());
  });

  it('carries Material Symbols on Android, where expo-symbols draws the icons with it', () => {
    expect(CUSTOMER_FONT_NOTICES.find((notice) => notice.name === 'Material Symbols')).toMatchObject({ licence: 'Apache-2.0', platform: 'android' });
    expect(read('node_modules/expo-symbols/package.json')).toContain('@expo-google-fonts/material-symbols');
  });

  it('quotes each copyright line word for word from the font’s own licence file', () => {
    for (const notice of OFL) {
      const file = words(read(LICENCE_FILES[notice.name]!));
      for (const line of notice.copyright) expect(file).toContain(words(line));
    }
  });

  it('shows the OFL word for word as each OFL font ships it', () => {
    for (const notice of OFL) {
      const file = read(LICENCE_FILES[notice.name]!);
      // SIL's own copies differ in one heading: "PERMISSION & CONDITIONS" (Google Fonts) or "AND" (Allo).
      const shipped = words(file.slice(file.indexOf('SIL OPEN FONT LICENSE Version 1.1'))).replace('PERMISSION & CONDITIONS', 'PERMISSION AND CONDITIONS');
      expect(words(OFL_TEXT.join('\n'))).toBe(shipped);
    }
  });

  it('says what every face does, in the traveller’s language', () => {
    for (const notice of [...CUSTOMER_FONT_NOTICES, ...Object.values(FAMILY_NOTICES)]) expect(FONT_USE[notice.name]).toBeDefined();
  });
});

describe('the map’s notices', () => {
  it('quotes MapLibre’s licence and copyright word for word from its package', () => {
    const file = words(read('node_modules/@maplibre/maplibre-react-native/LICENSE.md'));
    for (const paragraph of MIT_TEXT) expect(file).toContain(paragraph);
    for (const line of MAP_NOTICES.find(({ name }) => name === 'MapLibre React Native')!.lines.slice(0, 2)) expect(file).toContain(line);
  });

  it('names every source of the map and its places, with the licence', () => {
    expect(MAP_NOTICES.map(({ name }) => name)).toEqual(expect.arrayContaining(['OpenStreetMap', 'OpenMapTiles', 'GeoNames', 'Wikidata']));
    expect(MAP_NOTICES.find(({ name }) => name === 'GeoNames')!.lines.join(' ')).toMatch(/shortened.*Attribution 4\.0/);
  });

  it('credits every source of the heights, and leads to the page that asks for it', () => {
    const { lines, link } = MAP_NOTICES.find(({ name }) => name === 'Terrain Tiles (Mapzen, a Linux Foundation project)')!;
    for (const source of ['ArcticDEM', 'Australia', 'Austria', 'Canada', 'Europe', 'ETOPO1', 'Mexico', 'New Zealand', 'Norway', 'United Kingdom', '3DEP', 'Mapzen']) expect(lines.filter((line) => line.startsWith('* ') && line.includes(source))).toHaveLength(1);
    expect(link).toBe('https://github.com/tilezen/joerd/blob/master/docs/attribution.md');
  });

  it('names the face of the map’s letters, which the app carries, as its own licence file does', () => {
    expect(MAP_FONTS.every((font) => font.startsWith('Allo '))).toBe(true);
    const { lines } = MAP_NOTICES.find(({ name }) => name === 'Allo, on the map')!;
    const file = words(read(LICENCE_FILES.Allo!));
    for (const line of lines.slice(0, 2)) expect(file).toContain(line);
    expect(lines[2]).toBe('SIL Open Font License 1.1');
  });
});
