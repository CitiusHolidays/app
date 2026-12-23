import { customerTheme } from '@citius/ui';

/**
 * Every screen draws from the approved look: a colour by its role, a corner and a shadow from the
 * theme, type by its role and in sentence case. This reads the source, so a new screen is held to it too.
 */

const { readdirSync, readFileSync } = jest.requireActual<{
  readdirSync: (path: string, options: { withFileTypes: true }) => { isDirectory: () => boolean; name: string }[];
  readFileSync: (path: string, encoding: 'utf8') => string;
}>('node:fs');
// Jest runs from the app's folder.
const SRC = `${process.cwd()}/src`;

const { color, elevation, radius } = customerTheme;
/** A name read off `theme.<part>` that the theme does not have: one it had before, or a slip. */
const unknown = (part: string, names: object) => new RegExp(`\\b${part}\\.(?!(${Object.keys(names).join('|')})\\b|length\\b|\\w+\\()\\w+`);

/** `const { muted } = theme.color`: a name taken out of the theme's colours that is not one of them. */
const names = Object.keys(color).join('|');
const TAKEN = `\\{(?:\\s*(?:${names})\\b(?:\\s*:\\s*\\w+\\b)?\\s*,?)*\\s*(?!(?:${names})\\b)\\w[^{}]*\\}\\s*=\\s*(?:\\w+\\.)*color\\b(?!\\.)`;
/** An old tone, on the prop's own line or inside its braces on a later one. */
const OLD_TONE = `\\b(?:tone|tint)(?:=\\s*(?:\\{[^}]*?)?|:[^,}]*?)["'](?:muted|accent|primary|warning|onPrimary|onDark|onDarkMuted)["']`;
/** A colour given to a style or a prop as a word, also after a `?`: every word but `transparent` and the theme's own role names. `navy` is a role and a CSS colour of another blue, so it counts. */
const ROLE_WORDS = Object.keys(color).filter((name) => name !== 'navy').join('|');
const COLOUR_WORD = `\\b\\w*[cC]olor(?:: ?|=| = )\\{?\\s*(?:(?:(?!=>)[^,};])*?(?:\\?|:|\\|\\||&&)\\s*)?["'](?!(?:transparent|${ROLE_WORDS})["'])[a-zA-Z]+["']`;

const RULES: { name: string; pattern: RegExp }[] = [
  { name: 'a colour name the theme does not have', pattern: unknown('color', color) },
  { name: 'an old tone', pattern: new RegExp(OLD_TONE) },
  { name: 'a colour taken out of the theme that it does not have', pattern: new RegExp(TAKEN) },
  { name: 'a raw colour', pattern: new RegExp(`#[\\da-fA-F]{3,8}\\b(?=['"\`])|\\b(?:rgb|hsl)a?\\(|${COLOUR_WORD}`) },
  { name: 'a corner name the theme does not have', pattern: unknown('radius', radius) },
  { name: 'a hand-set corner', pattern: /\bborder\w*Radius(?::|=\{)(?! ?\([^()\n]*\) \/ 2\s*(?:[,}\n]|$))[^,}\n]*(?<![\w.]|\/ )[1-9]|\bconst \w*(RADIUS|CORNER)S? = [\d.]/ },
  { name: 'a shadow name the theme does not have', pattern: unknown('elevation', elevation) },
  { name: 'a hand-set shadow', pattern: /boxShadow: (?!theme\.elevation\.)|\bshadow(Color|Offset|Opacity|Radius)\b/ },
  { name: 'monospaced text, or an old type role', pattern: /variant=.*['"](mono|code|poster|answer)['"]|\btype\.(mono|code|poster|answer)\b/ },
  { name: 'forced capitals', pattern: /textTransform/ },
  { name: 'a hand-set text size', pattern: /\b(fontSize|lineHeight|letterSpacing)(: ?|=\{)[^,}\n]*(?<![\w.])[\d.]/ },
  { name: 'a face named by hand', pattern: /\bfontFamily(: ?|=)\{?['"`]/ },
];

/**
 * The launch screen repeats the native splash's own blue, which iOS draws as Display P3. One more
 * real exception needs no line here, as its size comes from a function this cannot read into: the
 * number in a map pin under 21 pt is 10 pt, or two digits would break (`pinNumberSize`, in
 * components/trip/pager-dots.ts, held by its own fit test).
 */
const ALLOWED = ["components/launch-curtain.tsx: a raw colour: const SPLASH_BLUE = Platform.OS === 'ios' ? '#032b88' : citius.blue;"];

/** Every slip in a source, each with the line it starts on. Matched on the whole text, as a prop's value can sit on a later line. */
function offences(source: string) {
  return RULES.flatMap(({ name, pattern }) =>
    [...source.matchAll(new RegExp(pattern, `${pattern.flags}g`))].map(({ index }) => `${name}: ${source.slice(source.lastIndexOf('\n', index) + 1).split('\n')[0]!.trim()}`)
  );
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('the look guard', () => {
  it.each([
    'backgroundColor: theme.color.ground',
    '<Text tone="muted">',
    "<Text tone={done ? 'muted' : 'ink'}>",
    "<Text\n  tone={\n    done ? 'muted' : 'ink'\n  }>",
    'const { ink, muted } = theme.color;',
    "color: 'white'",
    "backgroundColor: 'navy'",
    'borderRadius: large ? 20 : 12',
    'borderRadius: theme.radius.card - 4',
    'const BUBBLE_RADIUS = 20;',
    'fontSize: size < 22 ? 10 : 12',
    "fontFamily: 'Menlo'",
    "backgroundColor: on ? 'tomato' : theme.color.fill",
    "color={on ? 'red' : theme.color.ink}",
    "color: on ? 'white' : theme.color.ink",
    "color: 'hsl(12, 80%, 50%)'",
    "color: '#fff'",
    "color: 'rgba(0, 0, 0, 0.5)'",
    'borderRadius: theme.radius.hero',
    'borderTopLeftRadius: 12',
    'boxShadow: theme.elevation.raised',
    "boxShadow: '0 6px 18px red'",
    '<Text variant="mono">',
    "textTransform: 'uppercase'",
    'fontSize: 12',
  ])('catches %s', (line) => {
    expect(offences(line)).toHaveLength(1);
  });

  it.each(["colorScheme: 'dark'", "color: 'ink'", "iconColor: 'link'", "color: on ? 'ink' : 'quiet'", "color: kind === 'late' ? theme.color.now : theme.color.ink", 'theme.color.length', "color.startsWith('x')", 'borderRadius: (size + 8) / 2', 'const GLASS = { height: 48.8, radius: 14.5 };', 'const { ink, link: pressed } = theme.color;', 'borderRadius: size / 2', 'fontSize: type.body.fontSize', "backgroundColor: 'transparent'", '<Avatar tone="dark" />'])('lets %s through', (line) => {
    expect(offences(line)).toEqual([]);
  });

  it('finds nothing in the app but the splash blue', () => {
    expect(sourceFiles(SRC).flatMap((file) => offences(readFileSync(file, 'utf8')).map((offence) => `${file.slice(SRC.length + 1)}: ${offence}`))).toEqual(ALLOWED);
  });
});
