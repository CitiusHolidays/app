import { staffThemes } from '@citius/ui';

const { readdirSync, readFileSync } = jest.requireActual<{
  readdirSync: (path: string, options: { recursive: true }) => string[];
  readFileSync: (path: string, encoding: 'utf8') => string;
}>('node:fs');

// Jest runs from the app's folder.
const SRC = `${process.cwd()}/src`;
const FILES = readdirSync(SRC, { recursive: true })
  .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path) && !path.startsWith('test/'))
  .map((path) => ({ path, text: readFileSync(`${SRC}/${path}`, 'utf8') }));

const { color, elevation, radius } = staffThemes.light;
/** A name read off `theme.<part>` that the theme does not have: one it had before, or a slip. */
const unknown = (part: string, names: readonly string[]) => `\\b${part}\\.(?!(${names.join('|')})\\b|length\\b|\\w+\\()\\w+`;

/** `const { muted } = theme.color`: a name taken out of the theme's colours that is not one of them. */
const names = Object.keys(color).join('|');
const TAKEN = `\\{(?:\\s*(?:${names})\\b(?:\\s*:\\s*\\w+\\b)?\\s*,?)*\\s*(?!(?:${names})\\b)\\w[^{}]*\\}\\s*=\\s*(?:\\w+\\.)*color\\b(?!\\.)`;
/** An old tone, on the prop's own line or inside its braces on a later one. */
const OLD_TONE = `\\b(?:tone|tint)(?:=\\s*(?:\\{[^}]*?)?|:[^,}]*?)["'](?:muted|accent|primary|warning|onPrimary|onDark|onDarkMuted)["']`;

/** A colour given to a style or a prop as a word, also after a `?`: every word but `transparent` and the theme's own role names. `navy` is a role and a CSS colour of another blue, so it counts. */
const ROLE_WORDS = Object.keys(color).filter((name) => name !== 'navy').join('|');
const COLOUR_WORD = `\\b\\w*[cC]olor(?:: ?|=| = )\\{?\\s*(?:(?:(?!=>)[^,};])*?(?:\\?|:|\\|\\||&&)\\s*)?["'](?!(?:transparent|${ROLE_WORDS})["'])[a-zA-Z]+["']`;

/** What the screens may not use, each with the theme's own in its place. */
const OLD_LOOK: [what: string, pattern: RegExp][] = [
  ['a colour name the theme does not have', new RegExp(`${unknown('color', Object.keys(color))}|${OLD_TONE}|${TAKEN}`, 'g')],
  ['a raw colour', new RegExp(`#[\\da-fA-F]{3,8}\\b(?=['"\`])|\\b(?:rgb|hsl)a?\\(|["'](?:black|white)["']|${COLOUR_WORD}|\\b(?:citius|palette)\\.\\w+`, 'g')],
  ['a corner name the theme does not have', new RegExp(unknown('radius', Object.keys(radius)), 'g')],
  ['a corner set by hand', /\bborder\w*Radius(?::|=\{)(?! ?\([^()\n]*\) \/ 2\s*(?:[,}\n]|$))[^,}\n]*(?<![\w.]|\/ )[1-9][^,}\n]*|\bconst \w*(RADIUS|CORNER)S? = [\d.]+/g],
  ['a shadow set by hand', new RegExp(`\\bboxShadow: ?[\`'"]|\\bshadow(Color|Offset|Opacity|Radius)\\b|\\belevation: ?\\d|${unknown('elevation', Object.keys(elevation))}`, 'g')],
  ['monospaced or old type', /\b(?:variant|role)(?:=\s*(?:\{[^}]*?)?|: ?[^,}\n]*?)['"](answer|code|mono|poster)['"]|\btype\.(answer|code|mono|poster)\b/g],
  ['a face or a text size set by hand', /\bfontFamily(: ?|=)\{?['"`]|\b(fontSize|lineHeight|letterSpacing)(: ?|=\{)[^,}\n]*(?<![\w.])\d[^,}\n]*/g],
  ['forced capitals', /textTransform|\.toUpperCase\(\)(?! \+)/g],
];

/** Each a drawing or a figure the theme has no value for. */
const ALLOWED = [
  // Thin ticks and a coach's bars: the theme's smallest corner would turn them into dots.
  'features/headcount/tick-layout.ts: const TICK_CORNER = 2',
  'features/headcount/coach-picture.tsx: const BAR_CORNER = 4',
  // The figure face is drawn closer for its own large size; at a heading's size it keeps its natural spacing.
  'features/trips/today-count-card.tsx: letterSpacing: 0',
];

it.each([
  ['a colour name the theme does not have', 'backgroundColor: theme.color.ground'],
  ['a colour name the theme does not have', '<Text tone="muted">'],
  ['a colour name the theme does not have', "<Text\n  tone={\n    done ? 'muted' : 'ink'\n  }>"],
  ['a colour name the theme does not have', 'const { ink, muted } = theme.color;'],
  ['a raw colour', "color: '#fff'"],
  ['a raw colour', "color: 'white'"],
  ['a raw colour', "backgroundColor: 'navy'"],
  ['a raw colour', "borderColor: 'tomato'"],
  ['a raw colour', "color: 'rgba(0, 0, 0, 0.5)'"],
  ['a raw colour', "backgroundColor: on ? 'tomato' : theme.color.fill"],
  ['a raw colour', "color={on ? 'red' : theme.color.ink}"],
  ['a raw colour', "color: on ? theme.color.ink : 'white'"],
  ['a raw colour', "color: 'hsl(12, 80%, 50%)'"],
  ['a corner name the theme does not have', 'borderRadius: theme.radius.hero'],
  ['a corner set by hand', 'borderTopLeftRadius: 12'],
  ['a corner set by hand', 'borderRadius: large ? 20 : 12'],
  ['a corner set by hand', 'borderRadius: theme.radius.card - 4'],
  ['a corner set by hand', 'const BUBBLE_RADIUS = 20;'],
  ['a shadow set by hand', 'boxShadow: theme.elevation.raised'],
  ['a shadow set by hand', "boxShadow: '0 6px 18px red'"],
  ['monospaced or old type', '<Text variant="mono">'],
  ['monospaced or old type', "<Text variant={big ? 'poster' : 'display'}>"],
  ['a face or a text size set by hand', 'fontSize: size < 22 ? 10 : 12'],
  ['a face or a text size set by hand', "fontFamily: 'Menlo'"],
  ['forced capitals', "textTransform: 'uppercase'"],
])('catches %s: %s', (what, slip) => {
  expect(OLD_LOOK.filter(([, pattern]) => slip.match(pattern)).map(([name]) => name)).toEqual([what]);
});

it.each(["colorScheme: 'dark'", "color: 'ink'", "iconColor: 'link'", "color: on ? 'ink' : 'quiet'", "color: kind === 'late' ? theme.color.now : theme.color.ink", 'theme.color.length', "color.startsWith('x')", 'borderRadius: (size + 8) / 2', 'const GLASS = { height: 48.8, radius: 14.5 };', 'const { ink, link: pressed } = theme.color;', 'borderRadius: size / 2', 'fontSize: type.body.fontSize', "backgroundColor: 'transparent'", 'theme.color.fill', 'theme.radius.card', 'theme.elevation.rest', '<Avatar tone="dark" />', '<Text tone="quiet" variant="label">'])('lets %s through', (line) => {
  expect(OLD_LOOK.filter(([, pattern]) => line.match(pattern))).toEqual([]);
});

it.each(OLD_LOOK)('no screen uses %s', (_what, pattern) => {
  expect(FILES.length).toBeGreaterThan(100);
  expect(FILES.flatMap(({ path, text }) => [...text.matchAll(pattern)].map(([found]) => `${path}: ${found}`)).filter((found) => !ALLOWED.includes(found))).toEqual([]);
});
