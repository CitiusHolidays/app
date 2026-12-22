import { type FigureSet, type FontSet, type TypeRole, type TypeScale, typeScale, typeSet } from "./typefaces";

/**
 * Shared craft layer: spacing, motion, haptic moments and the accessibility floor. Type is in `typefaces.ts`.
 * Both apps share one set of colours, corners and shadows; density and text sizes are per app:
 * `staffTheme` for Connect, `customerTheme` for the customer app.
 */

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/**
 * Motion is feedback, not performance (emil-design-eng, animate-expo, the transitions.dev scale
 * mapped to React Native by usage). One vocabulary for both apps: durations in milliseconds,
 * curves as cubic-bezier control points (use the eased functions from `entrances.ts`, never a
 * bezier of your own), springs as Reanimated 4 `withSpring` configs (duration + damping ratio, so a
 * spring reads like a timed curve). Movement is transform and opacity on the UI thread; reduced
 * motion keeps fades and colour and drops travel, scale and overshoot. No app hard-codes a
 * duration or a curve: `motion-guard.test.ts` fails the suite when one does.
 */
export const motion = {
  /** Press feedback: in fast, out a touch slower, never below 0.97 scale. */
  pressIn: 120,
  pressRelease: 160,
  pressScale: 0.97,
  /** A colour or fill changing in place (a chip, a mark), tens of times a day. */
  colorChange: 120,
  /** The old text of a swap leaving, an island's content making way. */
  swapOut: 100,
  /** Text and small surface swaps. */
  quick: 150,
  /** Small closes: a pill, a skeleton, a notice leaving. Always quicker than its open. */
  exit: 150,
  /** A state flipping in place (a pill, a count). */
  stateChange: 160,
  /** Content arriving in place of a placeholder, a notice opening. */
  contentInsert: 200,
  /** Content arriving after a load, a step changing, an icon swapping. */
  fast: 250,
  /** A surface scaling up into place (the status island); its fade lands first, at `contentInsert`. */
  surfaceIn: 260,
  /** A surface on screen changing shape or making room (the island's morph): ease-in-out. */
  morph: 280,
  /**
   * A scroll the app starts itself (a refused field brought into view): the platform's own
   * animation runs about this long, so what waits on it (the field's shake) starts after.
   */
  scrollInto: 300,
  /** A photo replacing its blurhash, and the photo it stands in for while it decodes. */
  imageReveal: 350,
  imagePreview: 150,
  /** Rare, earned moments: a success badge, a seal. */
  emphasis: 500,
  /** The sheen across a completed bar: rare, decoration only. */
  sheen: 520,
  /**
   * Everyone here (CH1): the seal leads from the tap and the sheen follows this long after, so
   * the whole moment ends at `sheenAt + sheen` (600 ms).
   */
  sheenAt: 80,
  /** A toast: in, out, how long it stays, and how long when it carries an action (Undo). */
  toastIn: 250,
  toastOut: 200,
  toastShown: 4000,
  toastShownAction: 5000,
  /** Hold to confirm: the fill (linear) and the drain when let go early. */
  hold: 1500,
  holdDrain: 200,
  /** One turn of a spinner: a faster spinner reads as a faster app. */
  spin: 900,
  /** One breath of a skeleton, each way. */
  pulse: 1000,
  /** Nothing shows for a wait shorter than this: skeletons and spinners only after it. */
  showAfter: 300,
  /**
   * Delays for a group arriving together, first item first: non-uniform and capped at five, so
   * the whole group lands under 300 ms. Items past the fifth do not animate (`staggerDelay`).
   */
  stagger: [0, 40, 70, 95, 115] as readonly number[],
  /** Travel, in points: a text swap, a shake's small leg, a rise, a reveal, a toast. */
  distance: { micro: 4, small: 6, base: 8, medium: 12, toast: 16 },
  /** Travel for content rising into place (alias of `distance.base`). */
  rise: 8,
  /** Where scaled entrances start, settling to 1. Nothing starts lower than `popFrom`. */
  scale: { popFrom: 0.85, surface: 0.96, press: 0.97, hint: 0.98 },
  /** A refusal shake: each leg's offset in points, and each leg's length (ease-in-out). */
  shake: { legs: [8, -6, 4, 0] as readonly number[], legMs: 60 },
  /**
   * A value changing in place (`Ticker`): `default` for occasional values (a countdown, "Day 3 of
   * 8"); `frequent` for counts tapped tens of times a day (the headcount), quicker and shorter.
   */
  ticker: {
    default: { enter: 180, exit: 150 },
    frequent: { enter: 120, exit: 100 },
    /** Reduced motion: the digits cross-fade in place. */
    reduced: 120,
  },
  /** Strong ease-out: anything arriving, leaving or responding to a touch. */
  easeOut: [0.23, 1, 0.32, 1] as const,
  /** Something already on screen moving to a new place, a loop breathing. */
  easeInOut: [0.77, 0, 0.175, 1] as const,
  /**
   * Content sliding a long way on screen to make room (the island's room, ~50 pt): a gentle in-out
   * whose fastest frame is under twice its mean. `easeInOut` puts about four times the mean into
   * its fastest frame, so a 50 pt slide over 280 ms moved 11 pt in one frame and read as a jump.
   */
  easeSlide: [0.42, 0, 0.58, 1] as const,
  /** Sheets and drawers, a card growing into its screen (the iOS sheet curve). */
  easeDrawer: [0.32, 0.72, 0, 1] as const,
  /** A small overshoot for rare entrances only (a success badge); never on a close. */
  easePop: [0.34, 1.36, 0.64, 1] as const,
  /** Springs: overshoot only ever comes from a gesture's velocity, never from the config alone. */
  spring: {
    /** A gesture let go (drag-back, the flight home): carries the finger's speed, a trace of overshoot. Tuned on device. */
    release: { dampingRatio: 0.85, duration: 400 },
    /** A sheet or a swiped surface going where the finger sent it. */
    sheet: { dampingRatio: 0.8, duration: 300 },
    /** Back to rest after a drag that did not commit. */
    snapBack: { dampingRatio: 0.8, duration: 400 },
    /** A larger surface settling, no bounce. */
    settle: { dampingRatio: 1, duration: 400 },
    /** A segment thumb or a toggle following a tap: interruptible, keeps velocity, no bounce. */
    thumb: { dampingRatio: 1, duration: 220 },
  },
  /**
   * Values still at their Phase 3 settings, named here so no app hard-codes a number. Each names
   * the audit item and brief that retunes it; delete the entry when that lands.
   */
  shipped: {},
} as const;

/**
 * The delay of the `index`-th item of a group arriving together (0, 40, 70, 95, 115 ms), or null
 * past the fifth: that item is there from the first frame and does not animate.
 */
export function staggerDelay(index: number): number | null {
  return motion.stagger[index] ?? null;
}

/**
 * The colours screens read, by job ("Window", approved 2026-12-22). One navy family by day and by
 * night: ink on warm paper, white cards, a pale blue fill; at night navy ground and lifted navy.
 * Orange is only ever "now", and never carries a meaning alone: a word always says it too.
 */
export interface ColorRoles {
  // Grounds, from the page up.
  /** The page. */
  paper: string;
  /** Anything lying on the page: a card, a field, a round button. */
  raised: string;
  /** Sunk or chosen: a note, a progress track, the current tab, initials. */
  fill: string;
  /** A bar floating over the page (the tab bar, a dialog). */
  bar: string;
  /** A segmented control's track and the thumb in it. They trade places at night. */
  segmentTrack: string;
  segmentThumb: string;

  // Words.
  ink: string;
  /** Everything secondary. */
  quiet: string;
  /** Words and icons a person can press. */
  link: string;
  /** The word on the chosen item: blue by day, plain ink on the night fill. */
  chosen: string;
  /**
   * The words for what is happening now or needs a look. At night never small on `fill` or on
   * `panelRaised` (one colour): that pair is 4.39:1, under the 4.5 floor.
   */
  now: string;
  /** Done, here, received. */
  success: string;
  danger: string;

  // Actions and marks.
  /** The main action's fill, and the words on it: Citius blue by day, a white pill at night. */
  action: string;
  onAction: string;
  /**
   * The mark for now: a dot, a bar, today's segment. Citius orange, day and night. As small words
   * it goes on `navy` and `panel`, never on `panelRaised` at night (4.39:1, as `now`).
   */
  nowMark: string;
  /** Drawn on `nowMark` (the "!" of a status, today's number on the map). */
  onNowMark: string;
  /** Soft grounds behind a message, by its kind. */
  successSoft: string;
  warningSoft: string;
  dangerSoft: string;
  /** A field's or an empty control's outline (3:1). */
  controlBorder: string;
  /** Dashed ring for something still to come (3:1). */
  pending: string;
  /** An unlit tick, bar or dot. */
  tickOff: string;
  /**
   * Loading bars. See-through, so a bar shows on whatever it lies on: exactly `fill` on a card, a
   * step past it on `fill` itself.
   */
  placeholder: string;
  /** Rules and outlines. */
  line: string;
  /** The edge drawn round a raised card, the same as in `elevation`, for a card built in slices. */
  edge: string;

  // The navy layer: the trip card, the coach panel, the dock. Its words are the same day and night.
  navy: string;
  navyRaised: string;
  /** The lighter blue at the top of the drawn night sky, and the ember under it. */
  navyGlow: string;
  ember: string;
  emberClear: string;
  /** A navy panel on the page (a lifted navy at night), and a button or tile on it. */
  panel: string;
  panelRaised: string;
  onNavy: string;
  onNavyQuiet: string;
  onNavyLink: string;
  onNavySuccess: string;
  /** An outline on navy, and an unlit track. */
  onNavyLine: string;
  onNavyOff: string;
  /** The main action on navy or over a photo: a white pill, its words in `navy` or `nowOnLight`. */
  light: string;
  nowOnLight: string;
  /** Loading bars on navy or over a photo's ground. */
  placeholderOnDark: string;

  // Over a photo. The same day and night, but for `foot`.
  /** What a photo sinks into at its foot, and the water above it, when the photo gives no colour of its own. */
  foot: string;
  lake: string;
  /** Behind a window's glass while its photo loads. */
  cloud: string;
  /** A round control over a photo, its edge, and its glyph. */
  glass: string;
  glassEdge: string;
  onGlass: string;
  onGlassMuted: string;
  /** Secondary and tertiary words over a photo's darkened foot. */
  onPhotoMuted: string;
  onPhotoFaint: string;
  /** Navy laid over a photo: its top edge, a trace, clear, behind words at the top, the foot that carries type. */
  scrimTop: string;
  scrimSoft: string;
  scrimFaint: string;
  scrimClear: string;
  scrimTitle: string;
  scrimFoot: string;

  // The day map.
  mapGround: string;
  mapBlock: string;
  mapRoad: string;
  mapPark: string;
  mapWater: string;
  /** A day's card over the map. */
  mapCard: string;
}

/**
 * The names from before the Window colours, each now a role above (`withOldNames`), so both apps
 * keep building while their screens move over. Use the role; these go with slice 2d.
 */
export type OldColorName =
  | "accent" | "accentSoft" | "border" | "card" | "chrome" | "chromeEdge" | "dark" | "darkEdge" | "darkGlass" | "darkRaised"
  | "glassLight" | "glassRim" | "glassRimEdge" | "ground" | "inset" | "lift" | "live" | "mapCasing" | "muted"
  | "onDark" | "onDarkAccent" | "onDarkMuted" | "onDarkSuccess" | "onDarkTrack" | "onDarkWarning" | "onGlassLight" | "onLive" | "onPrimary"
  | "photoBase" | "photoGround" | "photoGroundRaised" | "photoOutline" | "posterGlow" | "posterGlowClear" | "posterSky" | "primary"
  | "progressOnPhoto" | "progressTrackOnPhoto" | "rule" | "surface" | "track" | "warning";

/**
 * Depth, as React Native `boxShadow` strings in one navy tint. `touch`: a thumb in its track.
 * `rest`: a card lying on the page. `float`: a bar over the page. Each starts with a 1 pt edge, so
 * a white card still shows on paper where a phone draws the soft part weakly.
 */
export interface Elevation {
  float: string;
  rest: string;
  touch: string;
  /** @deprecated `rest`; goes with slice 2d. */
  photo: string;
  /** @deprecated `rest`; goes with slice 2d. */
  raised: string;
}

export interface Radius {
  /** A card, a panel, a sheet's top. */
  card: number;
  /** Something inside a card: a note, a field, a tile. */
  inner: number;
  /** A small mark: an icon's tile, a loading bar. */
  small: number;
  /** Buttons, chips, bars. */
  pill: number;
  /** @deprecated `pill`; goes with slice 2d. */
  chip: number;
  /** @deprecated `inner`; goes with slice 2d. */
  control: number;
  /** @deprecated `card`; goes with slice 2d. */
  hero: number;
  /** @deprecated `inner`; goes with slice 2d. */
  inset: number;
  /** @deprecated `card`; goes with slice 2d. */
  surface: number;
}

export interface AppTheme {
  name: string;
  color: ColorRoles & Readonly<Record<OldColorName, string>>;
  elevation: Elevation;
  /** The face behind each font role, for the theme's script (see `themeForScript`). */
  font: FontSet;
  /** Faces for figures (`tabular` text), the same in every script. */
  figures: FigureSet;
  radius: Radius;
  /** Resting heights in points: a text field and a list row. */
  density: { field: number; row: number };
  /** Minimum touch target in points (staff 44, customer 48). */
  minTarget: number;
  /** Side margin of the phone frame. */
  frame: number;
  /** Which appearance the colours are for: status bars, native chrome and images follow it. */
  scheme: "light" | "dark";
  type: TypeScale;
}

/**
 * The Citius brand colours (website `src/app/globals.css`). Every ramp below is built around them,
 * and each one sits in its ramp exactly: blue at blue-900, orange at amber-400, green at sage-400,
 * lime at lime-300, night at night-950, paper at stone-50.
 */
export const citius = {
  blue: "#102a83",
  border: "#e2e8f0",
  green: "#8dc63f",
  ink: "#0f172a",
  light: "#f8fafc",
  lime: "#b5d439",
  muted: "#55647b",
  mutedOnDark: "#cbd5e1",
  night: "#0b1026",
  orange: "#f58220",
  orangeInk: "#8a3500",
  paper: "#fdfbf7",
} as const;

export type RampStep = 50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 950;
export type Ramp = Readonly<Record<RampStep, string>>;

/**
 * Colour ramps, 50 (lightest) to 950, made in OKLCH so each step is an even perceptual step, with
 * the Citius colours pinned in place (board pick 45: named ramps). Slate is the website's own
 * (Tailwind slate). Stone is the warm neutral the apps used before the Window colours, night the
 * navy neutral, amber the Citius orange, sage the Citius green, coral the error red
 * (#b42318 at 700, as on the website). On white, step 600 and darker pass 4.5:1 for text (amber
 * from 600, sage from 700), and 500 passes 3:1 for marks and outlines.
 * Screens use the semantic colours in `AppTheme`, never a ramp step directly.
 */
export const palette = {
  amber: { 50: "#fff5ee", 100: "#ffe8d9", 200: "#ffd2b6", 300: "#ffb485", 400: "#f58220", 500: "#df6b10", 600: "#b95404", 700: "#8a3500", 800: "#783000", 900: "#5c2200", 950: "#331406" },
  blue: { 50: "#f3f7fe", 100: "#e5edfe", 200: "#cdddfe", 300: "#aec7fe", 400: "#85aafe", 500: "#5a89ff", 600: "#3c6ae8", 700: "#2b53c6", 800: "#1f3e9d", 900: "#102a83", 950: "#0f1c3d" },
  coral: { 50: "#fef4f3", 100: "#fee7e3", 200: "#ffcfc8", 300: "#feb1a5", 400: "#ff8372", 500: "#ee5748", 600: "#cd382c", 700: "#b42318", 800: "#88140e", 900: "#65150f", 950: "#36100c" },
  lime: { 50: "#f5f9e9", 100: "#e9f3c6", 200: "#d6e794", 300: "#b5d439", 400: "#a4b91c", 500: "#899c00", 600: "#707f03", 700: "#5a6701", 800: "#454f02", 900: "#333c01", 950: "#1c2101" },
  night: { 50: "#f4f7fe", 100: "#e8edf8", 200: "#d7dcea", 300: "#c1c7d6", 400: "#a6acbc", 500: "#8990a2", 600: "#6e7688", 700: "#575f72", 800: "#41495c", 900: "#2e364a", 950: "#0b1026" },
  sage: { 50: "#ebffd8", 100: "#d4fcaf", 200: "#baf08a", 300: "#9edd67", 400: "#8dc63f", 500: "#64a52f", 600: "#4f8725", 700: "#4e7242", 800: "#39512f", 900: "#2a3d22", 950: "#11240a" },
  slate: { 50: "#f8fafc", 100: "#f1f5f9", 200: "#e2e8f0", 300: "#cbd5e1", 400: "#94a3b8", 500: "#64748b", 600: "#475569", 700: "#334155", 800: "#1e293b", 900: "#0f172a", 950: "#020617" },
  stone: { 50: "#fdfbf7", 100: "#f1ece5", 200: "#e1dbd3", 300: "#cdc6bd", 400: "#b3aba1", 500: "#978f85", 600: "#7c756c", 700: "#645e56", 800: "#4d4842", 900: "#3a3631", 950: "#211e19" },
} as const satisfies Record<string, Ramp>;

/** The same by day and by night: the navy layer, what lies over a photo, and the marks for now. */
const both = {
  cloud: "#9cc4dc",
  ember: "rgba(245, 130, 32, 0.42)",
  emberClear: "rgba(245, 130, 32, 0)",
  glass: "rgba(10, 48, 100, 0.62)",
  glassEdge: "rgba(244, 246, 252, 0.4)",
  lake: "#05588d",
  light: "#ffffff",
  mapCard: "rgba(11, 16, 38, 0.92)",
  navy: citius.night,
  navyGlow: "#1a2a6c",
  navyRaised: "#1c2647",
  nowMark: citius.orange,
  nowOnLight: "#ba3e00",
  onGlass: "#ffffff",
  onGlassMuted: "rgba(255, 255, 255, 0.84)",
  onNavy: "#f4f6fc",
  onNavyLine: "rgba(244, 246, 252, 0.4)",
  onNavyLink: "#a9c1ff",
  onNavyOff: "rgba(244, 246, 252, 0.3)",
  onNavyQuiet: "#b9c5de",
  onNavySuccess: citius.green,
  onNowMark: citius.night,
  onPhotoFaint: "rgba(255, 255, 255, 0.74)",
  onPhotoMuted: "rgba(255, 255, 255, 0.86)",
  placeholderOnDark: "rgba(244, 246, 252, 0.14)",
  scrimClear: "rgba(11, 16, 38, 0)",
  scrimFaint: "rgba(11, 16, 38, 0.05)",
  scrimFoot: "rgba(11, 16, 38, 0.88)",
  scrimSoft: "rgba(11, 16, 38, 0.25)",
  scrimTitle: "rgba(11, 16, 38, 0.66)",
  scrimTop: "rgba(11, 16, 38, 0.45)",
} as const;

/**
 * Day. Every text pair is at least 4.5:1 and every mark 3:1 (`tokens.test.ts` measures them).
 * `now` is a step darker than the drawn #c04100, which was 4.47 on `fill`. `danger` is a cool red,
 * so it is not taken for the orange words.
 */
const day: ColorRoles = {
  ...both,
  action: citius.blue,
  bar: "#ffffff",
  chosen: citius.blue,
  controlBorder: "#7d8495",
  danger: "#b3152f",
  dangerSoft: "#fbe4e7",
  edge: "rgba(11, 16, 38, 0.07)",
  fill: "#e8edf7",
  foot: "#0a3064",
  ink: citius.night,
  line: "rgba(11, 16, 38, 0.13)",
  link: citius.blue,
  mapBlock: "#cfd8ea",
  mapGround: "#e3e9f5",
  mapPark: "#cfe2c3",
  mapRoad: "#f8fafd",
  mapWater: "#a5c1ea",
  now: "#ba3e00",
  onAction: "#ffffff",
  panel: both.navy,
  panelRaised: both.navyRaised,
  paper: citius.paper,
  pending: "#4a546c",
  placeholder: "rgba(91, 126, 198, 0.14)",
  quiet: "#4a546c",
  raised: "#ffffff",
  segmentThumb: "#ffffff",
  segmentTrack: "#e8edf7",
  success: "#3a750a",
  successSoft: "#e4efdb",
  tickOff: "#cccfd6",
  warningSoft: "#fdeadb",
};

/** Night: a navy ground, lifted navy for what lies on it, and the light pill for the main action. */
const night: ColorRoles = {
  ...both,
  action: both.light,
  bar: both.navyRaised,
  chosen: both.onNavy,
  controlBorder: "#8b96b1",
  danger: "#ff9aa5",
  dangerSoft: "#40233f",
  edge: "rgba(185, 197, 222, 0.12)",
  fill: "#2a3768",
  foot: "#0a2046",
  ink: both.onNavy,
  line: "rgba(185, 197, 222, 0.18)",
  link: both.onNavyLink,
  mapBlock: "#222d55",
  mapGround: "#17203f",
  mapPark: "#234238",
  mapRoad: "#33406f",
  mapWater: "#1f4275",
  now: citius.orange,
  onAction: citius.night,
  panel: "#161e3e",
  panelRaised: "#2a3768",
  paper: citius.night,
  pending: both.onNavyQuiet,
  placeholder: "rgba(113, 144, 253, 0.22)",
  quiet: both.onNavyQuiet,
  raised: "#161e3e",
  segmentThumb: "#2a3768",
  segmentTrack: "#161e3e",
  success: citius.green,
  successSoft: "#1d3540",
  tickOff: "#444d6b",
  warningSoft: "#352a3e",
};

/** The roles' names, without the old ones. */
export const colorRoles = Object.keys(day) as (keyof ColorRoles)[];

/** Every old colour name, read from the role that replaces it. */
function withOldNames(roles: ColorRoles, lift: string): AppTheme["color"] {
  return {
    ...roles,
    accent: roles.link,
    accentSoft: roles.fill,
    border: roles.line,
    card: roles.raised,
    chrome: roles.paper,
    chromeEdge: roles.line,
    dark: roles.panel,
    darkEdge: roles.onNavyOff,
    darkGlass: roles.mapCard,
    darkRaised: roles.panelRaised,
    glassLight: roles.light,
    glassRim: roles.raised,
    glassRimEdge: roles.line,
    ground: roles.paper,
    inset: roles.fill,
    // A shadow's tint, for the few shadows the apps still write by hand; `elevation.float` replaces them.
    lift,
    live: roles.nowMark,
    mapCasing: roles.mapBlock,
    muted: roles.quiet,
    onDark: roles.onNavy,
    onDarkAccent: roles.onNavyLink,
    onDarkMuted: roles.onNavyQuiet,
    onDarkSuccess: roles.onNavySuccess,
    onDarkTrack: roles.onNavyOff,
    onDarkWarning: roles.nowMark,
    onGlassLight: roles.nowOnLight,
    onLive: roles.onNowMark,
    onPrimary: roles.onAction,
    photoBase: roles.navy,
    photoGround: roles.navy,
    photoGroundRaised: roles.navyRaised,
    photoOutline: roles.onNavyLine,
    posterGlow: roles.ember,
    posterGlowClear: roles.emberClear,
    posterSky: roles.navyGlow,
    primary: roles.action,
    progressOnPhoto: roles.onNavy,
    progressTrackOnPhoto: roles.onNavyOff,
    rule: roles.line,
    surface: roles.raised,
    track: roles.fill,
    warning: roles.now,
  };
}

const dayColors = withOldNames(day, "rgba(11, 16, 38, 0.2)");
const nightColors = withOldNames(night, "rgba(0, 0, 0, 0.55)");

const elevation = (touch: string, soft: string, float: string): Elevation => {
  const rest = `${touch}, ${soft}`;
  return { float, photo: rest, raised: rest, rest, touch };
};

const dayElevation = elevation(
  "0px 0px 0px 1px rgba(11, 16, 38, 0.07), 0px 1px 2px 0px rgba(11, 16, 38, 0.05)",
  "0px 18px 36px -22px rgba(11, 16, 38, 0.3)",
  "0px 0px 0px 1px rgba(11, 16, 38, 0.08), 0px 10px 28px -4px rgba(11, 16, 38, 0.2)",
);
const nightElevation = elevation(
  "0px 0px 0px 1px rgba(185, 197, 222, 0.12)",
  "0px 18px 36px -22px rgba(0, 0, 0, 0.6)",
  "0px 0px 0px 1px rgba(185, 197, 222, 0.16), 0px 10px 28px -4px rgba(0, 0, 0, 0.55)",
);

/** Corners, the same in both apps: 24, 16, 10 and pill. */
const corners = { card: 24, inner: 16, pill: 999, small: 10 } as const;
const radius: Radius = { ...corners, chip: corners.pill, control: corners.inner, hero: corners.card, inset: corners.inner, surface: corners.card };

/** Citius Connect by day, with staff density (58 pt rows, 44 pt targets, 16 pt body). */
export const staffTheme: AppTheme = {
  color: dayColors,
  density: { field: 52, row: 58 },
  elevation: dayElevation,
  figures: typeSet.figures,
  font: typeSet.latin,
  frame: 20,
  minTarget: 44,
  name: "citius-connect",
  radius,
  scheme: "light",
  type: typeScale(typeSet, { body: [16, 22], labelLine: 16, row: [16, 21] }),
};

/** Citius Connect at night. */
export const staffDarkTheme: AppTheme = {
  ...staffTheme,
  color: nightColors,
  elevation: nightElevation,
  name: "citius-connect-dark",
  scheme: "dark",
};

/**
 * The Citius customer app by day, in the traveller's sizes: 48 pt targets and a body a step larger
 * than the staff app's, because travellers include older readers.
 */
export const customerTheme: AppTheme = {
  color: dayColors,
  density: { field: 50, row: 60 },
  elevation: dayElevation,
  figures: typeSet.figures,
  font: typeSet.latin,
  frame: 20,
  minTarget: 48,
  name: "citius",
  radius,
  scheme: "light",
  type: typeScale(typeSet, { body: [17, 24], labelLine: 18, row: [17, 23] }),
};

/** The customer app at night. */
export const customerDarkTheme: AppTheme = {
  ...customerTheme,
  color: nightColors,
  elevation: nightElevation,
  name: "citius-dark",
  scheme: "dark",
};

/** Each app's light and dark theme; `ThemeProvider` picks one from the phone's appearance. */
export interface ThemePair {
  dark: AppTheme;
  light: AppTheme;
}
export const staffThemes: ThemePair = { dark: staffDarkTheme, light: staffTheme };
export const customerThemes: ThemePair = { dark: customerDarkTheme, light: customerTheme };

/**
 * Indic scripts: the interface roles take Noto Sans Devanagari; titles and `tabular` figures keep
 * their faces (`typefaces.ts`). Lines are at least 1.5 times the size (a quarter taller than Latin,
 * whichever is more) so matras above and below are not clipped, and nothing is letter-spaced or
 * forced to capitals: both break conjuncts and matras (Android turns ligatures off for spaced text).
 */
export function themeForScript(theme: AppTheme, script: "latin" | "indic"): AppTheme {
  if (script === "latin") {
    return theme;
  }
  const indic = (role: TypeRole): TypeRole => ({
    ...role,
    letterSpacing: 0,
    lineHeight: Math.max(Math.round(role.lineHeight * 1.25), Math.ceil(role.fontSize * 1.5)),
    uppercase: false,
  });
  const { type } = theme;
  return {
    ...theme,
    font: typeSet.indic,
    name: `${theme.name}-indic`,
    type: {
      answer: indic(type.answer),
      body: indic(type.body),
      bodyStrong: indic(type.bodyStrong),
      code: indic(type.code),
      dayTitle: indic(type.dayTitle),
      display: indic(type.display),
      figure: indic(type.figure),
      hero: indic(type.hero),
      label: indic(type.label),
      meta: indic(type.meta),
      mono: indic(type.mono),
      poster: indic(type.poster),
      rowTitle: indic(type.rowTitle),
      secondary: indic(type.secondary),
      section: indic(type.section),
      title: indic(type.title),
    },
  };
}
