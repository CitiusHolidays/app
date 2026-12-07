import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import {
  type AppTheme,
  customerDarkTheme,
  customerTheme,
  type Face,
  faces,
  staffDarkTheme,
  staffTheme,
  themeForScript,
  type TypeRole,
} from './tokens';

/** What a font file says about itself: its PostScript name (name ID 6) and OS/2 weight class. */
function readFace(path: string) {
  const font = readFileSync(path);
  const tables = new Map<string, number>();
  for (let i = 0, count = font.readUInt16BE(4); i < count; i += 1) {
    const record = 12 + i * 16;
    tables.set(font.toString('latin1', record, record + 4), font.readUInt32BE(record + 8));
  }
  const name = tables.get('name')!;
  const strings = name + font.readUInt16BE(name + 4);
  let postScriptName = '';
  for (let i = 0, count = font.readUInt16BE(name + 2); i < count && !postScriptName; i += 1) {
    const record = name + 6 + i * 12;
    if (font.readUInt16BE(record + 6) !== 6) continue;
    const platform = font.readUInt16BE(record);
    const start = strings + font.readUInt16BE(record + 10);
    const bytes = font.subarray(start, start + font.readUInt16BE(record + 8));
    postScriptName = platform === 3 || platform === 0 ? bytes.swap16().toString('utf16le') : bytes.toString('latin1');
  }
  return { postScriptName, weight: String(font.readUInt16BE(tables.get('OS/2')! + 4)) };
}

interface FontPlugin {
  android: { fonts: { fontDefinitions: { path: string; weight: number }[]; fontFamily: string }[] };
  ios: { fonts: string[] };
}

/** The expo-font plugin config in an app's app.json, with paths made absolute. */
function embedded(app: 'connect' | 'customer') {
  const appDir = resolve(__dirname, '../../../apps', app);
  const config = JSON.parse(readFileSync(join(appDir, 'app.json'), 'utf8'));
  const plugin = config.expo.plugins.find((entry: unknown) => Array.isArray(entry) && entry[0] === 'expo-font')?.[1] as FontPlugin;
  const ios = plugin.ios.fonts.map((path) => readFace(resolve(appDir, path)));
  const android = plugin.android.fonts.flatMap(({ fontDefinitions, fontFamily }) =>
    fontDefinitions.map(({ path, weight }) => ({ family: fontFamily, file: readFace(resolve(appDir, path)), weight: String(weight) }))
  );
  return { android, ios };
}

/** Every face a theme can draw: its font roles and its figures. */
const facesOf = (theme: AppTheme): Face[] => [...Object.values(theme.font), ...Object.values(theme.figures)];

const APPS = [
  { app: 'connect' as const, themes: [staffTheme, staffDarkTheme] },
  {
    app: 'customer' as const,
    themes: [customerTheme, customerDarkTheme, themeForScript(customerTheme, 'indic'), themeForScript(customerDarkTheme, 'indic')],
  },
];

describe.each(APPS)('$app embeds every face its themes name', ({ app, themes }) => {
  const { android, ios } = embedded(app);
  const used = [...new Map(themes.flatMap(facesOf).map((face) => [face.postScriptName, face])).values()];

  it.each(used.map((face) => [face.postScriptName, face] as const))('%s is in the iOS font list (UIAppFonts)', (_name, face) => {
    expect(ios.map((file) => file.postScriptName)).toContain(face.postScriptName);
  });

  it.each(used.map((face) => [face.postScriptName, face] as const))('%s is in its Android family at its weight', (_name, face) => {
    const definition = android.find((entry) => entry.family === face.family && entry.weight === face.weight);
    // The file registered for that family and weight is this very face.
    expect(definition?.file.postScriptName).toBe(face.postScriptName);
  });

  it('declares each Android weight as the file itself states it', () => {
    for (const entry of android) expect(entry.weight).toBe(entry.file.weight);
  });

  it('every type role draws from a font role the theme has', () => {
    for (const theme of themes) {
      for (const role of Object.values(theme.type) as TypeRole[]) expect(role.fontFamily && theme.font[role.fontFamily]).toBeTruthy();
    }
  });
});

describe('the face table', () => {
  it('names each face by what its file says: PostScript name and weight', () => {
    const files = [...embedded('customer').ios, ...embedded('connect').ios];
    for (const face of Object.values(faces)) {
      const file = files.find((entry) => entry.postScriptName === face.postScriptName);
      expect(file?.weight).toBe(face.weight);
    }
  });

  it('ships the OFL licence beside the vendored Allo files', () => {
    const licence = readFileSync(resolve(__dirname, '../fonts/allo/OFL.txt'), 'utf8');
    expect(licence).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });
});
