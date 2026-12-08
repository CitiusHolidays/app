import { OFL_TEXT } from '@citius/ui/src/licences';

import { CUSTOMER_FONT_NOTICES, FONT_USE } from './notices';

// Node's file reading, for this test alone: the app's own types leave Node out. Jest runs in the app's folder.
const { readFileSync } = jest.requireActual<{ readFileSync: (path: string, encoding: 'utf8') => string }>('node:fs');
const read = (path: string) => readFileSync(`${process.cwd()}/../../${path}`, 'utf8');
/** The words alone: line breaks, indents and rules of dashes drop out. */
const words = (text: string) => text.replace(/^\s*-{5,}\s*$/gm, '').replace(/\s+/g, ' ').trim();

/** Each OFL face's licence file, as shipped in its package. */
const LICENCE_FILES: Record<string, string> = {
  Allo: 'packages/ui/fonts/allo/OFL.txt',
  Halant: 'node_modules/@expo-google-fonts/halant/LICENSE_FONT',
  'JetBrains Mono': 'node_modules/@expo-google-fonts/jetbrains-mono/LICENSE_FONT',
  'Noto Sans Devanagari': 'node_modules/@expo-google-fonts/noto-sans-devanagari/LICENSE_FONT',
};

const OFL = CUSTOMER_FONT_NOTICES.filter((notice) => notice.licence === 'OFL-1.1');

describe('the customer app’s font notices', () => {
  it('has a notice for every font the app embeds, and no other', () => {
    const appJson = JSON.parse(read('apps/customer/app.json')) as { expo: { plugins: unknown[] } };
    const plugin = appJson.expo.plugins.find((entry) => Array.isArray(entry) && entry[0] === 'expo-font') as [string, { android: { fonts: { fontFamily: string }[] } }];
    const families = plugin[1].android.fonts.map((font) => font.fontFamily.replace('JetBrainsMono', 'JetBrains Mono').replace('NotoSansDevanagari', 'Noto Sans Devanagari'));
    expect(families.sort()).toEqual(OFL.map((notice) => notice.name).sort());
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
    for (const notice of CUSTOMER_FONT_NOTICES) expect(FONT_USE[notice.name]).toBeDefined();
  });
});
