import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { APACHE_TEXT, FONT_NOTICES, OFL_TEXT } from './licences';

const ROOT = join(__dirname, '../../..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');
/** The words alone: line breaks, indents and rules of dashes drop out. */
const words = (text: string) => text.replace(/^\s*-{5,}\s*$/gm, '').replace(/\s+/g, ' ').trim();

const LICENCE_FILES: Record<string, string> = {
  Allo: 'packages/ui/fonts/allo/OFL.txt',
  Halant: 'node_modules/@expo-google-fonts/halant/LICENSE_FONT',
  'JetBrains Mono': 'node_modules/@expo-google-fonts/jetbrains-mono/LICENSE_FONT',
};

describe('font notices', () => {
  it('quotes each copyright line from the font’s own licence file', () => {
    for (const notice of FONT_NOTICES.filter((entry) => entry.licence === 'OFL-1.1')) {
      const file = words(read(LICENCE_FILES[notice.name]!));
      for (const line of notice.copyright) expect(file).toContain(words(line));
    }
  });

  it('carries the OFL word for word, from the Allo package', () => {
    const file = read('packages/ui/fonts/allo/OFL.txt');
    expect(words(OFL_TEXT.join('\n'))).toBe(words(file.slice(file.indexOf('SIL OPEN FONT LICENSE Version 1.1'))));
  });

  it('carries the Apache 2.0 terms word for word, from the Material Symbols package', () => {
    const file = read('node_modules/@expo-google-fonts/material-symbols/LICENSE_FONT');
    const terms = file.slice(file.indexOf('Apache License'), file.indexOf('END OF TERMS AND CONDITIONS') + 'END OF TERMS AND CONDITIONS'.length);
    expect(words(APACHE_TEXT.join('\n'))).toBe(words(terms));
  });

  it('never repeats a paragraph, so a screen can key each one by its text', () => {
    for (const text of [OFL_TEXT, APACHE_TEXT]) expect(new Set(text).size).toBe(text.length);
  });

  it('has a notice for every font Connect embeds', () => {
    const appJson = JSON.parse(read('apps/connect/app.json')) as { expo: { plugins: unknown[] } };
    const plugin = appJson.expo.plugins.find((entry) => Array.isArray(entry) && entry[0] === 'expo-font') as [string, { android: { fonts: { fontFamily: string }[] } }];
    const families = plugin[1].android.fonts.map((font) => font.fontFamily.replace('JetBrainsMono', 'JetBrains Mono'));
    expect(families.sort()).toEqual(FONT_NOTICES.filter((notice) => notice.licence === 'OFL-1.1').map((notice) => notice.name).sort());
  });
});
