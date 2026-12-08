import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * No app hard-codes a duration or a curve: every timing reads a `motion` token and every curve is
 * one of the eased functions exported from `@citius/ui`, so one change to the tokens retunes both
 * apps. Values still waiting for their brief live in `motion.shipped`, not in the apps.
 */
const ROOT = join(__dirname, '../../..');
const APP_SOURCES = ['apps/connect/src', 'apps/customer/src'];

const RULES: { name: string; pattern: RegExp }[] = [
  // FadeIn.duration(200), new Keyframe({...}).duration(240)
  { name: 'a literal duration on a builder', pattern: /\.duration\(\s*\d/ },
  // withTiming(1, { duration: 200 }), transitionDuration: 140, animationDuration: '900ms'
  { name: 'a literal duration in a config or style', pattern: /[dD]uration['"]?\s*:\s*['"]?\d/ },
  // Easing.bezier(0.34, 1.56, …), cubicBezier(...motion.easeInOut)
  { name: 'a curve built in the app', pattern: /bezier\(/i },
];

/** Every hard-coded duration or curve in `source`, as "line: rule". */
function motionOffences(source: string) {
  return source.split('\n').flatMap((line, index) =>
    RULES.filter((rule) => rule.pattern.test(line)).map((rule) => `${index + 1}: ${rule.name}: ${line.trim()}`),
  );
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(path);
    // Tests may state the values they check; the rule is for what ships.
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('motion guard', () => {
  it('catches literal durations and app-built curves', () => {
    expect(motionOffences('const IN = FadeIn.duration(200);')).toHaveLength(1);
    expect(motionOffences('withTiming(1, { duration: 260, easing })')).toHaveLength(1);
    expect(motionOffences("{ animationDuration: '900ms' }")).toHaveLength(1);
    expect(motionOffences('transitionDuration: 140,')).toHaveLength(1);
    expect(motionOffences('const E = Easing.bezier(0.34, 1.56, 0.64, 1);')).toHaveLength(1);
    expect(motionOffences('const E = cubicBezier(...motion.easeInOut);')).toHaveLength(1);
  });

  it('lets tokens and the shared curves through', () => {
    expect(motionOffences('const IN = FadeIn.duration(motion.contentInsert).easing(EASE_OUT);')).toEqual([]);
    expect(motionOffences('withTiming(1, { duration: motion.surfaceIn, easing: EASE_OUT })')).toEqual([]);
    expect(motionOffences('transitionDuration: motion.colorChange,')).toEqual([]);
  });

  it('finds none under apps/*/src', () => {
    const offences = APP_SOURCES.flatMap((dir) =>
      sourceFiles(join(ROOT, dir)).flatMap((file) =>
        motionOffences(readFileSync(file, 'utf8')).map((offence) => `${relative(ROOT, file)}:${offence}`),
      ),
    );
    expect(offences).toEqual([]);
  });
});
