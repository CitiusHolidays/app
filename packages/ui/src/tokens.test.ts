import { type AppTheme, customerDarkTheme, customerTheme, faces, palette, staffDarkTheme, staffTheme, themeForScript, type TypeScale } from './tokens';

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

/** An rgba() colour laid over an opaque #rrggbb one, as #rrggbb. */
function over(top: string, base: string) {
  const match = /rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/.exec(top);
  if (!match) return top;
  const [r, g, b, a] = match.slice(1).map(Number) as [number, number, number, number];
  const n = Number.parseInt(base.slice(1), 16);
  const mix = (front: number, back: number) => Math.round(front * a + back * (1 - a));
  const hex = [mix(r, (n >> 16) & 255), mix(g, (n >> 8) & 255), mix(b, n & 255)].map((c) => c.toString(16).padStart(2, '0'));
  return `#${hex.join('')}`;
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
  ['onDark', 'dark'], ['onDarkMuted', 'dark'], ['onDark', 'darkRaised'], ['onDarkMuted', 'darkRaised'],
  ['onDarkAccent', 'dark'], ['onDarkSuccess', 'dark'], ['onDarkWarning', 'dark'],
  ['onDarkAccent', 'darkRaised'], ['onDarkSuccess', 'darkRaised'], ['onDarkWarning', 'darkRaised'],
  // A status's word in its own ink on the page (StatusPill), and the "!" on the live orange.
  ['success', 'ground'], ['warning', 'ground'], ['danger', 'ground'], ['onLive', 'live'],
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

describe.each([staffTheme, staffDarkTheme, customerTheme, customerDarkTheme])('$name over a photo', (theme) => {
  const c = theme.color;
  // The worst photo for white type is a white one; the foot's scrim is what makes it read.
  const footOnWhite = over(c.scrimFoot, '#ffffff');

  it('keeps type on the darkened foot at 4.5:1, even over a white picture', () => {
    expect(contrast(c.onGlass, footOnWhite)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(over(c.onPhotoMuted, footOnWhite), footOnWhite)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(over(c.onPhotoFaint, footOnWhite), footOnWhite)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps the poster title block (dates, chips) at 4.5:1 over a white picture', () => {
    const titleOnWhite = over(c.scrimTitle, '#ffffff');
    expect(contrast(c.onGlass, titleOnWhite)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(over(c.onPhotoMuted, titleOnWhite), titleOnWhite)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.onGlass, over(c.glass, titleOnWhite))).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps the bright timing pill readable over a dark picture', () => {
    expect(contrast(c.onGlassLight, over(c.glassLight, c.photoBase))).toBeGreaterThanOrEqual(4.5);
  });

  it('shows the live dot and the progress fill at 3:1 on the night layer', () => {
    expect(contrast(c.live, c.photoBase)).toBeGreaterThanOrEqual(3);
    expect(contrast(c.progressOnPhoto, over(c.progressTrackOnPhoto, footOnWhite))).toBeGreaterThanOrEqual(3);
  });
});

describe.each([staffTheme, staffDarkTheme, customerTheme, customerDarkTheme])('$name on the day map', (theme) => {
  const c = theme.color;
  it("rings the pager's current stop in ink at 3:1 on the map's ground and its roads", () => {
    expect(contrast(c.ink, c.mapGround)).toBeGreaterThanOrEqual(3);
    expect(contrast(c.ink, c.mapRoad)).toBeGreaterThanOrEqual(3);
  });
  it('keeps type on the dark glass card at 4.5:1 where it lies over a road', () => {
    const glass = over(c.darkGlass, c.mapRoad);
    expect(contrast(c.onDark, glass)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.onDarkMuted, glass)).toBeGreaterThanOrEqual(4.5);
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

const THEMES = [staffTheme, staffDarkTheme, customerTheme, customerDarkTheme];
const SANS = ['regular', 'medium', 'semibold'] as const;

describe.each(THEMES)('$name type roles', (theme) => {
  const roles = Object.entries(theme.type) as [keyof TypeScale, TypeScale[keyof TypeScale]][];

  it('draws the interface in Allo, titles in Halant and codes in JetBrains Mono', () => {
    expect(SANS.map((role) => theme.font[role].family)).toEqual(['Allo', 'Allo', 'Allo']);
    expect(theme.font.display).toBe(faces.halantRegular);
    expect(theme.font.mono).toBe(faces.monoMedium);
  });

  it('names a weight that matches its face', () => {
    for (const [, role] of roles) expect(role.fontWeight).toBe(theme.font[role.fontFamily!].weight);
  });

  it('caps Dynamic Type only for the display figures, serif titles and section headings', () => {
    const capped = roles.filter(([, role]) => role.maxFontSizeMultiplier !== undefined).map(([name]) => name);
    expect(capped.sort()).toEqual(['answer', 'display', 'hero', 'poster', 'section', 'title']);
  });

  it('keeps a section heading within twice its size, so one long word fits the screen at AX5', () => {
    // "Announcements" broke as "Announc/ements" at AX5 (3.1x). iOS's own 20 pt Title 3 grows less
    // than body text; at 2x the heading still reads as the largest text in its section.
    expect(theme.type.section.maxFontSizeMultiplier).toBe(2);
  });

  it('keeps a serif title within twice its size, as iOS grows its own 28 pt title', () => {
    expect(theme.type.title.maxFontSizeMultiplier).toBeLessThanOrEqual(2);
  });

  it('tightens Halant by 1-2% from 28pt up', () => {
    for (const [, role] of roles.filter(([, role]) => role.fontFamily === 'display' && role.fontSize >= 28)) {
      const tracking = -(role.letterSpacing ?? 0) / role.fontSize;
      expect(tracking).toBeGreaterThanOrEqual(0.01);
      expect(tracking).toBeLessThanOrEqual(0.02);
    }
  });

  it('leaves room under and over every line', () => {
    for (const [, role] of roles) expect(role.lineHeight).toBeGreaterThanOrEqual(role.fontSize * 1.08);
  });
});

describe.each(THEMES)('$name in an Indic script', (theme) => {
  const indic = themeForScript(theme, 'indic');

  it('swaps the interface roles to Noto Sans Devanagari and keeps Halant for titles', () => {
    expect(SANS.map((role) => indic.font[role])).toEqual([faces.notoRegular, faces.notoMedium, faces.notoSemiBold]);
    expect(indic.font.display).toBe(faces.halantRegular);
    expect(indic.font.mono).toBe(theme.font.mono);
  });

  it('keeps figures in Allo', () => {
    expect(indic.figures).toEqual(theme.figures);
    expect(SANS.map((role) => indic.figures[role].family)).toEqual(['Allo', 'Allo', 'Allo']);
  });

  it('raises every line to at least 1.5 times the size, and never lowers one', () => {
    for (const name of Object.keys(theme.type) as (keyof TypeScale)[]) {
      expect(indic.type[name].lineHeight).toBeGreaterThanOrEqual(indic.type[name].fontSize * 1.5);
      expect(indic.type[name].lineHeight).toBeGreaterThan(theme.type[name].lineHeight);
    }
  });

  it('drops letter-spacing and forced capitals, which break conjuncts', () => {
    for (const role of Object.values(indic.type)) {
      expect(role.letterSpacing).toBe(0);
      expect(role.uppercase).toBe(false);
    }
  });

  it('leaves Latin themes as they are', () => {
    expect(themeForScript(theme, 'latin')).toBe(theme);
  });
});
