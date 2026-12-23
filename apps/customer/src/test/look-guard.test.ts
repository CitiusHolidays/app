import { colorRoles, customerTheme } from '@citius/ui';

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

const roles = new Set<string>(colorRoles);
const oldColours = Object.keys(customerTheme.color).filter((name) => !roles.has(name)).join('|');

const RULES: { name: string; pattern: RegExp }[] = [
  { name: 'an old colour name', pattern: new RegExp(`\\bcolor\\.(${oldColours})\\b`) },
  { name: 'an old tone', pattern: /\b(tone|tint)=.*['"](muted|accent|primary|warning|onPrimary|onDark|onDarkMuted)['"]/ },
  { name: 'a raw colour', pattern: /#[\da-f]{3,8}\b(?=['"`])|\b(rgb|hsl)a?\(/i },
  { name: 'an old corner', pattern: /\bradius\.(chip|control|hero|inset|surface)\b/ },
  { name: 'a hand-set corner', pattern: /Radius: [1-9]/ },
  { name: 'an old shadow', pattern: /\belevation\.(photo|raised)\b/ },
  { name: 'a hand-set shadow', pattern: /boxShadow: (?!theme\.elevation\.)|\bshadow(Color|Offset|Opacity|Radius)\b/ },
  { name: 'monospaced text, or an old type role', pattern: /variant=.*['"](mono|code|poster|answer)['"]|\btype\.(mono|code|poster|answer)\b/ },
  { name: 'forced capitals', pattern: /textTransform/ },
  { name: 'a hand-set text size', pattern: /\b(fontSize|lineHeight|letterSpacing): [\d.]/ },
];

/** The launch screen repeats the native splash's own blue, which iOS draws as Display P3. */
const ALLOWED = ["components/launch-curtain.tsx: a raw colour: const SPLASH_BLUE = Platform.OS === 'ios' ? '#032b88' : citius.blue;"];

function offences(source: string) {
  return source.split('\n').flatMap((line) => RULES.filter(({ pattern }) => pattern.test(line)).map(({ name }) => `${name}: ${line.trim()}`));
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

  it('finds nothing in the app but the splash blue', () => {
    expect(sourceFiles(SRC).flatMap((file) => offences(readFileSync(file, 'utf8')).map((offence) => `${file.slice(SRC.length + 1)}: ${offence}`))).toEqual(ALLOWED);
  });
});
