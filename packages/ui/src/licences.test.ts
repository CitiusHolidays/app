import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { APACHE_TEXT, FAMILY_NOTICES, FONT_NOTICES, OFL_TEXT } from './licences';
import { families, type FamilyKey } from './typefaces';

const ROOT = join(__dirname, '../../..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');
/** The words alone: line breaks, indents and rules of dashes drop out. */
const words = (text: string) => text.replace(/^\s*-{5,}\s*$/gm, '').replace(/\s+/g, ' ').trim();

describe('font notices', () => {
  it.each(Object.keys(families) as FamilyKey[])('quotes each copyright line of %s from the font’s own licence file, and its name', (family) => {
    const notice = FAMILY_NOTICES[family];
    const file = words(read(families[family].licence));
    expect(notice.copyright.length).toBeGreaterThan(0);
    for (const line of notice.copyright) expect(file).toContain(words(line));
    expect(notice.name).toBe(families[family].name);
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
    const embedded = plugin[1].android.fonts.map((font) => Object.values(families).find((entry) => entry.family === font.fontFamily)!.name);
    expect(embedded.sort()).toEqual(FONT_NOTICES.filter((notice) => notice.licence === 'OFL-1.1').map((notice) => notice.name).sort());
  });
});
