import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { readFont, withLineHeights } from '../plugin/font-file';
import { fontPluginOptions, typeFiles, webFonts, withFontList } from '../plugin/type-files';
import { type AppTheme, customerDarkTheme, customerTheme, staffDarkTheme, staffTheme, themeForScript } from './tokens';
import { type AppName, embeddedFaces, embeddedFamilies, type Face, faces, families, type FamilyKey, TYPE_SET, type TypeRole, typeScale, type TypeSetName, typeSets, typeSteps } from './typefaces';

const ROOT = join(__dirname, '../../..');
const read = (path: string) => readFileSync(join(ROOT, path));
const SETS = Object.keys(typeSets) as TypeSetName[];
const APPS: AppName[] = ['connect', 'customer'];

describe('the files made from typefaces.ts', () => {
  it.each(typeFiles().map((file) => [file.path, file.contents] as const))('%s is up to date: run `bun run type` in packages/ui', (path, contents) => {
    expect(read(path).equals(contents)).toBe(true);
  });

  it('see a changed list: another set, or one face short, is not what app.json holds', () => {
    for (const app of APPS) {
      const appJson = read(`apps/${app}/app.json`).toString('utf8');
      for (const list of [embeddedFaces(app).slice(1), [...embeddedFaces(app), faces.poppinsSemiBold, faces.halantRegular]]) expect(withFontList(appJson, list)).not.toBe(appJson);
    }
  });
});

describe('every face', () => {
  const all = Object.values(faces);

  it.each(all.map((face) => [face.postScriptName, face] as const))('%s is what its file says: name, weight and heights', (_name, face) => {
    const file = readFont(read(face.file));
    expect(file.postScriptName).toBe(face.postScriptName);
    expect(file.weight).toBe(face.weight);
    const { ascent, cap, descent } = families[face.from].heights;
    expect(file.ascent).toBeCloseTo(ascent, 3);
    expect(file.cap).toBeCloseTo(cap, 3);
    expect(file.descent).toBeCloseTo(descent, 3);
  });

  it('comes under the SIL Open Font License, from a licence file that ships with it', () => {
    for (const { licence } of Object.values(families)) expect(read(licence).toString('utf8')).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });
});

describe('our copy of Halant', () => {
  const original = read('node_modules/@expo-google-fonts/halant/400Regular/Halant_400Regular.ttf');
  const ours = read(faces.halantRegular.file);

  it('differs from the original only in its line: 1000 up and 340 down, from 1089 and 486', () => {
    expect(readFont(original)).toMatchObject({ ascent: 1.089, descent: 0.486 });
    expect(readFont(ours)).toEqual({ ...readFont(original), ascent: 1, descent: 0.34 });
    // Put back, it is the original again, byte for byte: nothing it draws was touched.
    expect(withLineHeights(ours, { ascent: 1.089, descent: 0.486 }).equals(original)).toBe(true);
  });

  it('sets its capitals in the middle of its line, as the interface face does', () => {
    const lift = (family: FamilyKey) => {
      const { ascent, cap, descent } = families[family].heights;
      return cap / 2 - (ascent - descent) / 2;
    };
    expect(Math.abs(lift('halant'))).toBeLessThanOrEqual(0.01);
    expect(Math.abs(lift('allo'))).toBeLessThanOrEqual(0.01);
  });
});

/**
 * The approved type, written out by hand so that an accidental edit to `typefaces.ts` fails here.
 * Never fill it in from that file. Tracking is in ems, and in points in the last columns.
 * A role: Latin face, Hindi face, weight, size, line height, tracking in points, largest growth.
 */
type ApprovedRole = [latin: string, hindi: string, weight: string, size: number, line: number, tracking: number, cap: number | null];
interface Approved {
  figures: Record<string, string>;
  overrides: object;
  roles: Record<string, ApprovedRole>;
  tracking: object;
  typeSteps: object;
}
const APPROVED: Record<TypeSetName, Approved> = {
  A: {
    figures: { figure: 'Allo-Regular', medium: 'Allo-Medium', regular: 'Allo-Regular', semibold: 'Allo-SemiBold' },
    overrides: { bandCount: [48, 60], fraction: 30, longName: [32, 36], passName: [42, 46] },
    roles: {
      answer: ['Allo-Regular', 'NotoSansDevanagari-Regular', '400', 50, 56, -1.5, 1.5],
      body: ['Allo-Regular', 'NotoSansDevanagari-Regular', '400', 17, 24, 0, null],
      bodyStrong: ['Allo-SemiBold', 'NotoSansDevanagari-SemiBold', '600', 17, 24, 0, null],
      code: ['JetBrainsMono-Medium', 'JetBrainsMono-Medium', '500', 13, 18, 0, null],
      dayTitle: ['Halant-Regular', 'Halant-Regular', '400', 50, 50, -0.6, 1.5],
      display: ['Halant-Regular', 'Halant-Regular', '400', 40, 44, -0.48, 1.5],
      figure: ['Allo-Regular', 'NotoSansDevanagari-Regular', '400', 50, 56, -1.5, 1.5],
      hero: ['Halant-Regular', 'Halant-Regular', '400', 64, 64, -0.77, 1.2],
      label: ['Allo-Medium', 'NotoSansDevanagari-Medium', '500', 13, 18, 0, null],
      meta: ['Allo-Medium', 'NotoSansDevanagari-Medium', '500', 13, 18, 0, null],
      mono: ['JetBrainsMono-Medium', 'JetBrainsMono-Medium', '500', 11, 15, 0.9, null],
      poster: ['Halant-Regular', 'Halant-Regular', '400', 46, 50, -0.55, 1.4],
      rowTitle: ['Allo-SemiBold', 'NotoSansDevanagari-SemiBold', '600', 17, 24, 0, null],
      secondary: ['Allo-Regular', 'NotoSansDevanagari-Regular', '400', 15, 21, 0, null],
      section: ['Halant-Regular', 'Halant-Regular', '400', 28, 32, -0.34, 1.85],
      title: ['Halant-Regular', 'Halant-Regular', '400', 28, 32, -0.34, 2],
    },
    tracking: { figure: -0.03, text: 0, title: -0.012 },
    typeSteps: {
      bandCount: { fontSize: 48, letterSpacing: -0.58, lineHeight: 60 },
      fraction: { fontSize: 30 },
      longName: { fontSize: 32, letterSpacing: -0.38, lineHeight: 36 },
      passName: { fontSize: 42, lineHeight: 46 },
      photoName: { fontSize: 46, lineHeight: 50 },
    },
  },
  B: {
    figures: { figure: 'Poppins-SemiBold', medium: 'Inter-Medium', regular: 'Inter-Regular', semibold: 'Inter-SemiBold' },
    overrides: { bandCount: [41, 53], fraction: 26, longName: [27, 35], passName: [36, 46] },
    roles: {
      answer: ['Poppins-SemiBold', 'Poppins-SemiBold', '600', 44, 50, -0.66, 1.5],
      body: ['Inter-Regular', 'NotoSansDevanagari-Regular', '400', 17, 24, -0.24, null],
      bodyStrong: ['Inter-SemiBold', 'NotoSansDevanagari-SemiBold', '600', 17, 24, -0.24, null],
      code: ['JetBrainsMono-Medium', 'JetBrainsMono-Medium', '500', 13, 18, 0, null],
      dayTitle: ['Poppins-SemiBold', 'Poppins-SemiBold', '600', 44, 44, -1.32, 1.5],
      display: ['Poppins-SemiBold', 'Poppins-SemiBold', '600', 34, 44, -1.02, 1.5],
      figure: ['Poppins-SemiBold', 'Poppins-SemiBold', '600', 44, 50, -0.66, 1.5],
      hero: ['Poppins-SemiBold', 'Poppins-SemiBold', '600', 56, 64, -1.68, 1.2],
      label: ['Inter-Medium', 'NotoSansDevanagari-Medium', '500', 13, 18, -0.18, null],
      meta: ['Inter-Medium', 'NotoSansDevanagari-Medium', '500', 13, 18, -0.18, null],
      mono: ['JetBrainsMono-Medium', 'JetBrainsMono-Medium', '500', 11, 15, 0.9, null],
      poster: ['Poppins-SemiBold', 'Poppins-SemiBold', '600', 40, 46, -1.2, 1.4],
      rowTitle: ['Inter-SemiBold', 'NotoSansDevanagari-SemiBold', '600', 17, 24, -0.24, null],
      secondary: ['Inter-Regular', 'NotoSansDevanagari-Regular', '400', 15, 21, -0.21, null],
      section: ['Poppins-SemiBold', 'Poppins-SemiBold', '600', 23, 29, -0.69, 1.85],
      title: ['Poppins-SemiBold', 'Poppins-SemiBold', '600', 23, 29, -0.69, 2],
    },
    tracking: { figure: -0.015, text: -0.014, title: -0.03 },
    typeSteps: {
      bandCount: { fontSize: 41, letterSpacing: -1.23, lineHeight: 53 },
      fraction: { fontSize: 26 },
      longName: { fontSize: 27, letterSpacing: -0.81, lineHeight: 35 },
      passName: { fontSize: 36, lineHeight: 46 },
      photoName: { fontSize: 40, lineHeight: 46 },
    },
  },
};

it.each(SETS)('type set %s holds the approved faces, sizes, line heights and tracking', (name) => {
  const { figures, indic, latin, overrides, tracking } = typeSets[name];
  // The body, label and row sizes are each app's own: given here, so only their face and tracking are checked.
  const scale = typeScale(typeSets[name], { body: [17, 24], labelLine: 18, row: [17, 24] });
  const roles = Object.entries(scale).map(([role, type]: [string, TypeRole]) => [
    role,
    [latin[type.fontFamily].postScriptName, indic[type.fontFamily].postScriptName, type.fontWeight, type.fontSize, type.lineHeight, type.letterSpacing ?? 0, type.maxFontSizeMultiplier ?? null],
  ]);
  const { typeSteps: steps, ...approved } = APPROVED[name];
  expect({
    figures: Object.fromEntries(Object.entries(figures).map(([role, face]) => [role, face.postScriptName])),
    overrides,
    roles: Object.fromEntries(roles),
    tracking,
  }).toEqual(approved);
  // The app builds `typeSteps` for the set in use only; the other set's come from the overrides above.
  if (name === TYPE_SET) expect(typeSteps).toEqual(steps);
});

describe.each(SETS)('type set %s', (name) => {
  const set = typeSets[name];
  const scale = typeScale(set, { body: [17, 24], labelLine: 18, row: [17, 23] });
  const roles = Object.entries(scale) as [keyof typeof scale, TypeRole][];

  it.each(APPS)('%s embeds every face the set draws there, and none of the other set', (app) => {
    const drawn = [...Object.values(set.latin), ...Object.values(set.figures), ...(app === 'customer' ? Object.values(set.indic) : [])];
    const embedded = embeddedFaces(app, set);
    expect(new Set(embedded)).toEqual(new Set(drawn));
    const other = { A: ['inter', 'poppins'], B: ['allo', 'halant'] }[name] as FamilyKey[];
    for (const family of embeddedFamilies(app, set)) expect(other).not.toContain(family);
  });

  it('registers each face in its Android family at its weight, and loads it on the web by name', () => {
    const embedded = embeddedFaces('customer', set);
    const { android, ios } = fontPluginOptions(embedded);
    const web = webFonts(embedded);
    expect(ios.fonts).toHaveLength(embedded.length);
    for (const face of embedded) {
      const family = android.fonts.find((entry) => entry.fontFamily === face.family);
      expect(family?.fontDefinitions).toContainEqual({ path: `../../${face.file}`, weight: Number(face.weight) });
      expect(web).toContain(`"${face.postScriptName}": require(`);
    }
  });

  it('names a weight that matches each role’s face, in every script', () => {
    for (const [, role] of roles) for (const fonts of [set.latin, set.indic]) expect(role.fontWeight).toBe(fonts[role.fontFamily].weight);
  });

  it('leaves room under and over every line; only a title that stands on one line may be as tight as its size', () => {
    const oneLine = ['dayTitle', 'hero'];
    for (const [key, role] of roles) expect(role.lineHeight).toBeGreaterThanOrEqual(role.fontSize * (oneLine.includes(key) ? 1 : 1.08));
  });

  it('keeps answer the same as figure until it goes', () => {
    expect(scale.answer).toEqual(scale.figure);
  });
});

const THEMES: [string, AppTheme, AppName][] = [
  ['connect', staffTheme, 'connect'],
  ['connect, night', staffDarkTheme, 'connect'],
  ['customer', customerTheme, 'customer'],
  ['customer, night', customerDarkTheme, 'customer'],
  ['customer, Hindi', themeForScript(customerTheme, 'indic'), 'customer'],
  ['customer, Hindi, night', themeForScript(customerDarkTheme, 'indic'), 'customer'],
];

it.each(THEMES)('%s draws only faces its app embeds', (_name, theme, app) => {
  const embedded = embeddedFaces(app);
  for (const face of [...Object.values(theme.font), ...Object.values(theme.figures)] as Face[]) expect(embedded).toContain(face);
});
