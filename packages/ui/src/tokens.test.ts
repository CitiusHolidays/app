import { contrast, over } from './contrast-for-tests';
import { type AppTheme, type ColorRoles, colorRoles, customerDarkTheme, customerTheme, palette, staffDarkTheme, staffTheme, themeForScript } from './tokens';
import { type TypeRole, type TypeScale, typeSet } from './typefaces';

type Role = keyof ColorRoles;
type Pair = readonly [words: Role, ground: Role];
const THEMES = [staffTheme, staffDarkTheme, customerTheme, customerDarkTheme];

const cross = (words: Role[], grounds: Role[]): Pair[] => words.flatMap((word) => grounds.map((ground) => [word, ground] as const));

/** Every ink on every ground of the page: WCAG AA, 4.5:1. A new ink or ground joins its list and is measured on all the others. */
const PAGE_INKS: Role[] = ['ink', 'quiet', 'link', 'chosen', 'now', 'success', 'danger'];
const PAGE_GROUNDS: Role[] = ['paper', 'raised', 'fill', 'bar', 'segmentTrack', 'segmentThumb', 'successSoft', 'warningSoft', 'dangerSoft'];
/** Every ink of the navy layer on every navy ground. */
const NAVY_INKS: Role[] = ['onNavy', 'onNavyQuiet', 'onNavyLink', 'onNavySuccess'];
const NAVY_GROUNDS: Role[] = ['navy', 'navyRaised', 'navyGlow', 'panel', 'panelRaised', 'foot'];

const TEXT: Pair[] = [
  ...cross(PAGE_INKS, PAGE_GROUNDS),
  ...cross(NAVY_INKS, NAVY_GROUNDS),
  // The words for now on a navy panel.
  ['nowMark', 'panel'], ['nowMark', 'panelRaised'],
  // Words and marks on a filled button, disc or pill.
  ['onAction', 'action'], ['onAction', 'danger'], ['navy', 'light'], ['nowOnLight', 'light'], ['navy', 'onNavy'], ['onNowMark', 'nowMark'],
  // The "!" and the tick inside a status disc.
  ['raised', 'danger'], ['raised', 'success'],
];
/**
 * The one pair of colours under 4.5: Citius orange on the lifted navy of the night (`fill`,
 * `segmentThumb`, `panelRaised`) is 4.39. Small orange words never sit there (`now` and `nowMark`
 * in tokens.ts say so), so the pair is held at 3:1, enough for a mark or large type.
 */
const NEVER_SMALL_AT_NIGHT: Pair[] = [['now', 'fill'], ['now', 'segmentThumb'], ['nowMark', 'panelRaised']];
const isException = (theme: AppTheme, [words, ground]: Pair) => theme.scheme === 'dark' && NEVER_SMALL_AT_NIGHT.some((pair) => pair[0] === words && pair[1] === ground);

/** Marks and outlines a person must see (control edges, pending rings, lit ticks beside unlit ones): 3:1. */
const MARKS: Pair[] = [
  ['controlBorder', 'raised'], ['controlBorder', 'paper'], ['pending', 'raised'], ['pending', 'paper'], ['link', 'tickOff'], ['success', 'tickOff'],
  ['plum', 'raised'], ['plum', 'paper'],
  ['action', 'paper'], ['action', 'raised'], ['nowMark', 'navy'], ['nowMark', 'panel'],
];

describe.each(THEMES)('$name colours', (theme) => {
  it.each(TEXT.filter((pair) => !isException(theme, pair)))('%s on %s reads at 4.5:1 or more', (words, ground) => {
    expect(contrast(theme.color[words], theme.color[ground])).toBeGreaterThanOrEqual(4.5);
  });
  it.each(MARKS)('%s against %s shows at 3:1 or more', (mark, ground) => {
    expect(contrast(theme.color[mark], theme.color[ground])).toBeGreaterThanOrEqual(3);
  });
});

describe('the words for now', () => {
  it('are a step darker by day than the drawn #c04100, which does not read on the fill', () => {
    expect(contrast('#c04100', staffTheme.color.fill)).toBeLessThan(4.5);
    expect(staffTheme.color.now).toBe('#ba3e00');
    expect(contrast(staffTheme.color.now, staffTheme.color.fill)).toBeGreaterThanOrEqual(4.5);
  });
  it('have one exception, on the lifted navy of the night, which still shows at 3:1', () => {
    const under = THEMES.flatMap((theme) => TEXT.filter(([words, ground]) => contrast(theme.color[words], theme.color[ground]) < 4.5).map((pair) => `${theme.scheme} ${pair.join(' on ')}`));
    expect([...new Set(under)]).toEqual(['dark now on fill', 'dark now on segmentThumb', 'dark nowMark on panelRaised']);
    for (const [words, ground] of NEVER_SMALL_AT_NIGHT) expect(contrast(staffDarkTheme.color[words], staffDarkTheme.color[ground])).toBeGreaterThanOrEqual(3);
  });
});

/**
 * The faintest loading bar in the approved pictures is the pale fill on paper, 1.136:1 (R5-states,
 * Journeys loading). No bar may be fainter than that on anything it can lie on.
 */
const FAINTEST_BAR = 1.13;

describe.each(THEMES)('$name loading bars', (theme) => {
  const c = theme.color;
  it('are the approved pale fill on a card', () => {
    expect(over(c.placeholder, c.raised)).toBe(c.fill);
  });
  it.each<Role>([...PAGE_GROUNDS, 'navy', 'panel', 'panelRaised'])('show on %s', (ground) => {
    expect(contrast(over(c.placeholder, c[ground]), c[ground])).toBeGreaterThanOrEqual(FAINTEST_BAR);
  });
  it.each<Role>(NAVY_GROUNDS)('show on %s when marked dark', (ground) => {
    expect(contrast(over(c.placeholderOnDark, c[ground]), c[ground])).toBeGreaterThanOrEqual(FAINTEST_BAR);
  });
});

/** The approved colours (R4 `tokens.css`), so a change to one is a decision and never a slip. */
describe('the approved colours', () => {
  const picked = (theme: AppTheme) => {
    const { action, bar, fill, ink, line, link, now, nowMark, onAction, panel, panelRaised, paper, quiet, raised, segmentThumb, segmentTrack, success } = theme.color;
    return { action, bar, fill, ink, line, link, now, nowMark, onAction, panel, panelRaised, paper, quiet, raised, segmentThumb, segmentTrack, success };
  };
  it('are these by day', () => {
    expect(picked(staffTheme)).toEqual({
      action: '#102a83', bar: '#ffffff', fill: '#e8edf7', ink: '#0b1026', line: 'rgba(11, 16, 38, 0.13)', link: '#102a83', now: '#ba3e00', nowMark: '#f58220', onAction: '#ffffff',
      panel: '#0b1026', panelRaised: '#1c2647', paper: '#fdfbf7', quiet: '#4a546c', raised: '#ffffff', segmentThumb: '#ffffff', segmentTrack: '#e8edf7', success: '#3a750a',
    });
  });
  it('are these at night', () => {
    expect(picked(staffDarkTheme)).toEqual({
      action: '#ffffff', bar: '#1c2647', fill: '#2a3768', ink: '#f4f6fc', line: 'rgba(185, 197, 222, 0.18)', link: '#a9c1ff', now: '#f58220', nowMark: '#f58220', onAction: '#0b1026',
      panel: '#161e3e', panelRaised: '#2a3768', paper: '#0b1026', quiet: '#b9c5de', raised: '#161e3e', segmentThumb: '#2a3768', segmentTrack: '#161e3e', success: '#8dc63f',
    });
  });
  it('are the same in both apps, with the same corners and shadows', () => {
    for (const [staff, customer] of [[staffTheme, customerTheme], [staffDarkTheme, customerDarkTheme]] as const) {
      expect(customer.color).toEqual(staff.color);
      expect(customer.elevation).toEqual(staff.elevation);
      expect(customer.radius).toEqual(staff.radius);
    }
    expect(staffTheme.radius).toMatchObject({ card: 24, inner: 16, small: 10 });
  });
  it('go by one name each: no second name for a colour, a corner, a shadow or a text size', () => {
    for (const { color, elevation, radius, type } of THEMES) {
      expect(Object.keys(color).sort()).toEqual([...colorRoles].sort());
      expect(Object.keys(radius).sort()).toEqual(['card', 'inner', 'pill', 'small']);
      expect(Object.keys(elevation).sort()).toEqual(['float', 'rest', 'touch']);
      expect(Object.keys(type).sort()).toEqual(['body', 'bodyStrong', 'dayTitle', 'display', 'figure', 'hero', 'label', 'meta', 'rowTitle', 'secondary', 'section', 'title']);
    }
  });
});

describe('depth', () => {
  it.each(THEMES)('starts every shadow of $name with a 1 pt edge, so a card shows where a shadow is weak', (theme) => {
    for (const shadow of [theme.elevation.touch, theme.elevation.rest, theme.elevation.float]) expect(shadow).toMatch(/^0px 0px 0px 1px rgba\(/);
    expect(theme.elevation.rest).toContain(theme.color.edge);
  });
});

describe.each(THEMES)('$name over a photo', (theme) => {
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
    expect(contrast(c.nowOnLight, over(c.light, c.navy))).toBeGreaterThanOrEqual(4.5);
  });

  it("shows the orange dot and the days gone at 3:1 on navy and over a photo's foot", () => {
    expect(contrast(c.nowMark, c.navy)).toBeGreaterThanOrEqual(3);
    expect(contrast(c.onNavy, over(c.onNavyOff, footOnWhite))).toBeGreaterThanOrEqual(3);
  });
});

describe.each(THEMES)('$name lit seats', (theme) => {
  const c = theme.color;
  /** The middle of an unlit seat, measured in the coach picture. */
  const UNLIT_SEAT = '#3a4052';
  it.each<Role>(['navy', 'panel', 'panelRaised'])('show at 3:1 or more on %s and against an unlit bar there', (ground) => {
    expect(contrast(c.lamp, c[ground])).toBeGreaterThanOrEqual(3);
    expect(contrast(c.lamp, over(c.onNavyOff, c[ground]))).toBeGreaterThanOrEqual(3);
  });
  it('show at 3:1 or more against an unlit seat, in the approved cream', () => {
    expect(contrast(c.lamp, UNLIT_SEAT)).toBeGreaterThanOrEqual(3);
    expect(c.lamp).toBe('#f7e6c6');
  });
});

describe.each(THEMES)('$name on the day map', (theme) => {
  const c = theme.color;
  it("rings the pager's current stop in ink at 3:1 on the map's ground and its roads", () => {
    expect(contrast(c.ink, c.mapGround)).toBeGreaterThanOrEqual(3);
    expect(contrast(c.ink, c.mapRoad)).toBeGreaterThanOrEqual(3);
  });
  it("reads the day numbers at 4.5:1: gone on a block, still to come on paper", () => {
    expect(contrast(c.quiet, c.mapBlock)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.ink, c.mapBlock)).toBeGreaterThanOrEqual(4.5);
  });
  it('reads its names at 4.5:1 on all that may lie under them, and those of the waters on water', () => {
    for (const ground of [c.mapGround, c.mapBeach, c.mapPark, c.mapWood, c.mapBuilding, c.mapRoad, c.mapRoadUsual, c.mapRoadSmall]) expect(contrast(c.mapName, ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.mapNameWater, c.mapWater)).toBeGreaterThanOrEqual(4.5);
  });
  it('lets a lane be followed: by its edge in the sun, and by its own light among the buildings at night', () => {
    if (theme.scheme === 'light') for (const ground of [c.mapGround, c.mapBuilding, c.mapRoadSmall]) expect(contrast(c.mapRoadEdge, ground)).toBeGreaterThanOrEqual(1.75);
    else for (const ground of [c.mapGround, c.mapBuilding, c.mapPark, c.mapWood]) expect(contrast(c.mapRoadSmall, ground)).toBeGreaterThanOrEqual(1.5);
  });
  it('takes a railway neither for water nor for a road, at night', () => {
    if (theme.scheme !== 'dark') return;
    expect(contrast(c.mapRail, c.mapWater)).toBeGreaterThanOrEqual(1.8);
    expect(contrast(c.mapRail, c.mapGround)).toBeGreaterThanOrEqual(1.4);
    for (const road of [c.mapRoad, c.mapRoadUsual, c.mapRoadSmall]) expect(contrast(c.mapRail, c.mapGround)).toBeLessThan(contrast(road, c.mapGround) - 0.3);
  });
  it('edges a pin at 3:1 on land, woods and water', () => {
    for (const ground of [c.mapGround, c.mapPark, c.mapWood, c.mapWater]) expect(contrast(c.mapPinEdge, ground)).toBeGreaterThanOrEqual(3);
  });
  it('keeps the orange of now the strongest thing: 2.4 to 1 or more against any road at night', () => {
    if (theme.scheme === 'dark') for (const road of [c.mapRoad, c.mapRoadUsual, c.mapRoadSmall]) expect(contrast(c.nowMark, road)).toBeGreaterThanOrEqual(2.4);
  });
  it('keeps type on the dark glass card at 4.5:1 where it lies over a road', () => {
    const glass = over(c.mapCard, c.mapRoad);
    expect(contrast(c.onNavy, glass)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.onNavyQuiet, glass)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('palette', () => {
  it('keeps the Citius colours exactly, in their ramps', () => {
    expect([palette.blue[900], palette.amber[400], palette.sage[400], palette.lime[300], palette.night[950]]).toEqual([
      '#102a83', '#f58220', '#8dc63f', '#b5d439', '#0b1026',
    ]);
  });
  it('steps darker from 50 to 950 in every ramp', () => {
    for (const ramp of Object.values(palette)) {
      const steps = Object.values(ramp).map((hex) => contrast(hex, '#ffffff'));
      for (let i = 1; i < steps.length; i += 1) expect(steps[i]).toBeGreaterThan(steps[i - 1]!);
    }
  });
});

const SANS = ['regular', 'medium', 'semibold'] as const;

describe.each(THEMES)('$name type roles', (theme) => {
  const roles = Object.entries(theme.type) as [keyof TypeScale, TypeScale[keyof TypeScale]][];

  it('draws in the faces of the type set in use', () => {
    expect(theme.font).toBe(typeSet.latin);
    expect(theme.figures).toBe(typeSet.figures);
  });

  it('names a weight that matches its face', () => {
    for (const [, role] of roles) expect(role.fontWeight).toBe(theme.font[role.fontFamily!].weight);
  });

  it('caps Dynamic Type only for the large figure, titles and section headings', () => {
    const capped = roles.filter(([, role]) => role.maxFontSizeMultiplier !== undefined).map(([name]) => name);
    expect(capped.sort()).toEqual(['dayTitle', 'display', 'figure', 'hero', 'section', 'title']);
  });

  it('keeps a section heading’s largest size at 52 points, so one long word fits the screen at AX5', () => {
    // "Announcements" broke as "Announc/ements" at AX5 (3.1x). iOS's own 20 pt Title 3 grows less
    // than body text. "Announcements" in Halant is 6.7 ems wide: 348 points at 52, on a 350-point column.
    const { fontSize, maxFontSizeMultiplier } = theme.type.section;
    expect(fontSize * maxFontSizeMultiplier!).toBeLessThanOrEqual(52);
    expect(maxFontSizeMultiplier).toBeGreaterThanOrEqual(1.8);
  });

  it('keeps a serif title within twice its size, as iOS grows its own 28 pt title', () => {
    expect(theme.type.title.maxFontSizeMultiplier).toBeLessThanOrEqual(2);
  });

  it('tightens every title by its set’s own tracking', () => {
    for (const [, role] of roles.filter(([, role]) => role.fontFamily === 'display')) {
      expect((role.letterSpacing ?? 0) / role.fontSize).toBeCloseTo(typeSet.tracking.title, 3);
    }
  });
});

const size = ({ fontSize, lineHeight }: TypeRole) => `${fontSize}/${lineHeight}`;
const sizes = ({ type }: AppTheme) => ({ body: size(type.secondary), button: size(type.bodyStrong), lead: size(type.body), name: size(type.rowTitle), small: [size(type.label), size(type.meta)] });

describe('the approved text sizes', () => {
  it.each([staffTheme, staffDarkTheme])('in $name', (theme) => {
    expect(sizes(theme)).toEqual({ body: '15/21', button: '15/21', lead: '17/24', name: '17/21', small: ['13/18', '13/18'] });
  });
  it.each([customerTheme, customerDarkTheme])('in $name', (theme) => {
    expect(sizes(theme)).toEqual({ body: '15/21', button: '17/24', lead: '17/24', name: '17/24', small: ['13/18', '13/18'] });
  });
});

describe.each(THEMES)('$name in an Indic script', (theme) => {
  const indic = themeForScript(theme, 'indic');

  it('swaps the interface roles to Noto Sans Devanagari and keeps the title face', () => {
    expect(SANS.map((role) => indic.font[role].postScriptName)).toEqual(['NotoSansDevanagari-Regular', 'NotoSansDevanagari-Medium', 'NotoSansDevanagari-SemiBold']);
    expect(indic.font.display).toBe(theme.font.display);
  });

  it('keeps the figure faces', () => {
    expect(indic.figures).toBe(theme.figures);
  });

  it('raises every line to at least 1.5 times the size, and never lowers one', () => {
    for (const name of Object.keys(theme.type) as (keyof TypeScale)[]) {
      expect(indic.type[name].lineHeight).toBeGreaterThanOrEqual(indic.type[name].fontSize * 1.5);
      expect(indic.type[name].lineHeight).toBeGreaterThan(theme.type[name].lineHeight);
    }
  });

  it('drops letter-spacing, which breaks conjuncts', () => {
    for (const role of Object.values(indic.type)) expect(role.letterSpacing).toBe(0);
  });

  it('leaves Latin themes as they are', () => {
    expect(themeForScript(theme, 'latin')).toBe(theme);
  });
});
