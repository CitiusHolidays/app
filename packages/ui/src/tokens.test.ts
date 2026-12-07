import { type AppTheme, customerDarkTheme, customerTheme, palette, staffDarkTheme, staffTheme } from './tokens';

/** WCAG 2 contrast ratio of two #rrggbb colours. */
function contrast(a: string, b: string) {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (hex: string) => {
    const n = Number.parseInt(hex.slice(1), 16);
    return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
  };
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

type Key = keyof AppTheme['color'];
/** Text on its backgrounds: WCAG AA, 4.5:1. */
const TEXT: [Key, Key][] = [
  ['ink', 'ground'], ['ink', 'card'], ['ink', 'inset'],
  ['muted', 'ground'], ['muted', 'card'], ['muted', 'inset'],
  ['accent', 'ground'], ['accent', 'card'], ['accent', 'accentSoft'],
  ['onPrimary', 'primary'],
  ['success', 'card'], ['success', 'successSoft'],
  ['warning', 'card'], ['warning', 'warningSoft'],
  ['danger', 'card'], ['danger', 'dangerSoft'],
  ['onDark', 'dark'], ['onDarkMuted', 'dark'], ['onDark', 'darkRaised'],
];
/** Marks and outlines a person must see (control edges, pending rings, filled ticks): 3:1. */
const MARKS: [Key, Key][] = [['controlBorder', 'card'], ['pending', 'card'], ['accent', 'tickOff'], ['primary', 'ground']];

describe.each([staffTheme, staffDarkTheme, customerTheme, customerDarkTheme])('$name colours', (theme) => {
  it.each(TEXT)('%s on %s reads at 4.5:1 or more', (fg, bg) => {
    expect(contrast(theme.color[fg], theme.color[bg])).toBeGreaterThanOrEqual(4.5);
  });
  it.each(MARKS)('%s against %s shows at 3:1 or more', (fg, bg) => {
    expect(contrast(theme.color[fg], theme.color[bg])).toBeGreaterThanOrEqual(3);
  });
});

describe('palette', () => {
  it('keeps the Citius colours exactly, in their ramps', () => {
    expect([palette.blue[900], palette.amber[400], palette.sage[400], palette.lime[300], palette.night[950], palette.stone[50]]).toEqual([
      '#102a83', '#f58220', '#8dc63f', '#b5d439', '#0b1026', '#fdfbf7',
    ]);
  });
  it('steps darker from 50 to 950 in every ramp', () => {
    for (const ramp of Object.values(palette)) {
      const steps = Object.values(ramp).map((hex) => contrast(hex, '#ffffff'));
      for (let i = 1; i < steps.length; i += 1) expect(steps[i]).toBeGreaterThan(steps[i - 1]!);
    }
  });
});
