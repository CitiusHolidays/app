import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * No worklet gives a parameter a default. The worklets plugin copies to the UI thread only what a
 * worklet's body names, not its default parameters: `function f(x = LIMIT) { 'worklet'; … }` reads
 * `LIMIT` on the UI thread, finds nothing and crashes the app on the first call (seen on Android:
 * "Property 'DISMISS_FLICK' doesn't exist"). Jest runs worklets as plain JS, so only this catches
 * it. Resolve the default in the body instead: `const limit = x ?? LIMIT;`.
 */
const ROOT = join(__dirname, '../../..');
const SOURCES = ['apps/connect/src', 'apps/customer/src', 'packages/ui/src', 'packages/core/src'];

/** A function's parameter list followed, before anything else, by the 'worklet' directive. */
const WORKLETS = [
  // function name(params): Type { 'worklet'
  /function\s*\w*\s*\(([^)]*)\)[^{]*\{\s*['"]worklet['"]/g,
  // (params) => { 'worklet'   and   (params): Type => { 'worklet'
  /\(([^()]*)\)\s*(?::[^=]*)?=>\s*\{\s*['"]worklet['"]/g,
];

/** A default value in a parameter list: an `=` that is not part of `=>`, `==`, `<=` or `>=`. */
const DEFAULT = /[^=!<>]=(?![=>])/;

/** Every worklet in `source` whose parameters carry a default, as "line: params". */
function workletDefaults(source: string) {
  return WORKLETS.flatMap((pattern) =>
    [...source.matchAll(pattern)]
      .map((match) => ({ at: source.slice(0, match.index).split('\n').length, params: match[1] ?? '' }))
      .filter(({ params }) => DEFAULT.test(` ${params}`))
      .map(({ at, params }) => `${at}: (${params.replace(/\s+/g, ' ').trim()})`),
  );
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('worklet guard', () => {
  it('catches a default parameter on a worklet, and only there', () => {
    expect(workletDefaults("function f(x: number, k = LIMIT): number {\n  'worklet';\n  return x * k;\n}")).toHaveLength(1);
    expect(workletDefaults("export function g({\n  a,\n  b = LIMIT,\n}: { a: number; b?: number }) {\n  'worklet';\n}")).toHaveLength(1);
    expect(workletDefaults("const h = (x = 1) => {\n  'worklet';\n  return x;\n};")).toHaveLength(1);
    expect(workletDefaults("function ok(x: number, k?: number) {\n  'worklet';\n  return x >= (k ?? LIMIT);\n}")).toEqual([]);
    expect(workletDefaults('function plain(x = LIMIT) {\n  return x;\n}')).toEqual([]);
  });

  it('finds none in the apps and packages', () => {
    const files = SOURCES.flatMap((dir) => sourceFiles(join(ROOT, dir)));
    expect(files.length).toBeGreaterThan(0);
    const offences = files.flatMap((file) =>
      workletDefaults(readFileSync(file, 'utf8')).map((offence) => `${relative(ROOT, file)}:${offence}`),
    );
    expect(offences).toEqual([]);
  });
});
