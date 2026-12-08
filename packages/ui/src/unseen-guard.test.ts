import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * No text is hidden by a clear colour. On Android a fully clear colour is the number 0, which React
 * Native also uses for "no colour set", so the text is drawn in the platform's default black (the
 * Headcount card's held widest states drew "All" over "000 of 300 here"). Hide held room with its
 * container at `opacity: 0` instead, which both platforms draw as set.
 */
const ROOT = join(__dirname, '../../..');
const SOURCES = ['apps/connect/src', 'apps/customer/src', 'packages/ui/src'];

// color: 'transparent', color="transparent", color: '#0000', color: 'rgba(0, 0, 0, 0)'. Only the
// text `color`: a clear `backgroundColor` or `borderColor` is drawn as clear.
const CLEAR_TEXT = /\bcolor\s*[:=]\s*\{?\s*['"](transparent|#0000|#00000000|rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\))['"]/i;

/** Every line of `source` that hides text with a clear colour, as "line: text". */
function clearTextColours(source: string) {
  return source.split('\n').flatMap((line, index) => (CLEAR_TEXT.test(line) ? [`${index + 1}: ${line.trim()}`] : []));
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('unseen guard', () => {
  it('catches a text colour made clear', () => {
    expect(clearTextColours("  unseen: { color: 'transparent' },")).toHaveLength(1);
    expect(clearTextColours('  ghost: { color: "transparent" },')).toHaveLength(1);
    expect(clearTextColours('<Icon color="transparent" />')).toHaveLength(1);
    expect(clearTextColours("style={{ color: 'rgba(0, 0, 0, 0)' }}")).toHaveLength(1);
    expect(clearTextColours("{ color: '#00000000' }")).toHaveLength(1);
  });

  it('lets clear fills and edges, and opacity, through', () => {
    expect(clearTextColours("backgroundColor: 'transparent',")).toEqual([]);
    expect(clearTextColours("borderBottomColor: 'transparent',")).toEqual([]);
    expect(clearTextColours('unseen: { opacity: 0 },')).toEqual([]);
    expect(clearTextColours("color: theme.color.muted,")).toEqual([]);
  });

  it('finds none in either app or the shared kit', () => {
    const offences = SOURCES.flatMap((dir) =>
      sourceFiles(join(ROOT, dir)).flatMap((file) => clearTextColours(readFileSync(file, 'utf8')).map((offence) => `${relative(ROOT, file)}:${offence}`)),
    );
    expect(offences).toEqual([]);
  });
});
