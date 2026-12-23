import { connectThemes } from '@/lib/theme';

const { readdirSync, readFileSync } = jest.requireActual<{
  readdirSync: (path: string, options: { recursive: true }) => string[];
  readFileSync: (path: string, encoding: 'utf8') => string;
}>('node:fs');
const { colorRoles } = jest.requireActual<{ colorRoles: readonly string[] }>('@citius/ui');

// Jest runs from the app's folder.
const SRC = `${process.cwd()}/src`;
const FILES = readdirSync(SRC, { recursive: true })
  .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path) && !path.startsWith('test/'))
  .map((path) => ({ path, text: readFileSync(`${SRC}/${path}`, 'utf8') }));

const oldNames = Object.keys(connectThemes.light.color).filter((name) => !colorRoles.includes(name));
const oldColours = oldNames.join('|');
/** `tone="dark"` is not a colour: it is how the kit's `Avatar` and `Tag` are told they lie on navy. */
const oldTones = oldNames.filter((name) => name !== 'dark').join('|');

/** What the screens may not use, each with the theme's own in its place. */
const OLD_LOOK: [what: string, pattern: RegExp][] = [
  ['an old colour name', new RegExp(`\\bcolor\\.(${oldColours})\\b|\\b(tone|tint)[=:] ?\\{?["'](${oldTones})["']`, 'g')],
  ['a raw colour', /#[\da-f]{3,8}\b(?=['"`])|\brgba?\(|['"](black|white)['"]|\b(citius|palette)\.\w+/gi],
  ['an old corner name', /\bradius\.(chip|control|hero|inset|surface)\b/g],
  ['a corner set by hand', /\bborder(\w*)Radius: ?\d+/g],
  ['a shadow set by hand', /\bboxShadow: ?[`'"]|\bshadow(Color|Offset|Opacity|Radius)\b|\belevation: ?\d|\belevation\.(photo|raised)\b/g],
  ['monospaced or old type', /\b(variant|role)[=:] ?\{?['"](answer|code|mono|poster)['"]|\btype\.(answer|code|mono|poster)\b/g],
  ['forced capitals', /textTransform|\.toUpperCase\(\)(?! \+)/g],
];

it.each(OLD_LOOK)('no screen uses %s', (_what, pattern) => {
  expect(FILES.length).toBeGreaterThan(100);
  expect(FILES.flatMap(({ path, text }) => [...text.matchAll(pattern)].map(([found]) => `${path}: ${found}`))).toEqual([]);
});
