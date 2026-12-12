/**
 * Shared craft layer: spacing, motion, haptic moments, type roles and the accessibility floor.
 * Palettes, radii and density are per app: `staffTheme` for Connect, `customerTheme` for the
 * customer app.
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

export interface AppTheme {
  name: string;
  color: {
    /** Citius blue: data and the one active state (filled ticks, selected segment, links). */
    accent: string;
    /** A tint behind accent text or marks (a selected row, an info note). */
    accentSoft: string;
    /** Outline of a pill or an outlined control (a white pill's edge). */
    border: string;
    /** Resting card fill: raised paper, one step lighter than the stone ground. */
    card: string;
    /** Light glass on chrome only (the tab accessory, the compact header): never on content. */
    chrome: string;
    /** The hairline edge of chrome glass. */
    chromeEdge: string;
    controlBorder: string;
    danger: string;
    dangerSoft: string;
    /** Floating dark layer: the action tray and the profile card. */
    dark: string;
    /** Edge of a raised element on the dark layer (an avatar on the profile card). */
    darkEdge: string;
    /**
     * A dark card that carries its own scrim, over a photo or the drawn map only (the day plan's
     * pager card): translucent warm night, so the picture shows through at its edges.
     */
    darkGlass: string;
    /** A raised element on the dark layer (an avatar on the profile card). */
    darkRaised: string;
    /** Frosted round control over a photo (the Back button on a trip's hero). */
    glass: string;
    /** Edge of a glass control over a photo. */
    glassEdge: string;
    /**
     * The thick frosted rim of the up-next widget (borrowed from Direction B, board pick 39) and
     * its bright edge: the panel sits inside the rim like a pane in its frame.
     */
    glassRim: string;
    glassRimEdge: string;
    ground: string;
    ink: string;
    /** Inset panel inside a card: sunk to the ground's tone. */
    inset: string;
    /** Soft drop shadow under a lifted thumb (the selected segment). */
    lift: string;
    muted: string;
    onDark: string;
    onDarkMuted: string;
    /** Data and progress marks on the dark layer (the island's progress, the departure widget). */
    onDarkAccent: string;
    /** Done and synced on the dark layer (the island's check, a toast's tick grid on night). */
    onDarkSuccess: string;
    /** Unlit segments and tracks on the dark layer. */
    onDarkTrack: string;
    /** Needs a look, on the dark layer (a refused stop in the island). */
    onDarkWarning: string;
    /** Glyphs on a glass control over a photo. */
    onGlass: string;
    /** A bright pill over a photo (a trip's timing), and its text. */
    glassLight: string;
    onGlassLight: string;
    /** Secondary text over a photo's darkened foot (dates, the group's name). */
    onPhotoMuted: string;
    /** Tertiary text over a photo (the party line). */
    onPhotoFaint: string;
    /** The ground a photo sits on before any pixel of it arrives. */
    photoBase: string;
    /** The outline of a read-only chip on a photo's darkened foot (a trip's group). */
    photoOutline: string;
    /** The drawn cover for a destination with no photo: a night sky and a low orange glow. */
    posterSky: string;
    posterGlow: string;
    posterGlowClear: string;
    /** Darkening over a photo: the top edge, clear in the middle, the foot that carries type. */
    scrimTop: string;
    /** A light darkening at the top of a card, and a trace of it mid-photo. */
    scrimSoft: string;
    scrimFaint: string;
    scrimClear: string;
    scrimFoot: string;
    /** Behind type at the top of a photo (the poster hero's title block): white reads at 4.5:1 over a white picture. */
    scrimTitle: string;
    /** A trip under way: the live dot, today's day. Citius orange in both appearances. */
    live: string;
    /** A mark drawn on the live orange (the "!" of a status that needs attention): its dark ink, in both appearances. */
    onLive: string;
    /** Progress over a photo: the trip's days gone (Citius lime) on a faint track. */
    progressOnPhoto: string;
    progressTrackOnPhoto: string;
    /** The day-plan panel, in the map palette of board pick 16: water, parks, roads, blocks. */
    mapWater: string;
    mapPark: string;
    mapRoad: string;
    /** The darker edge either side of a drawn road. */
    mapCasing: string;
    mapBlock: string;
    mapGround: string;
    /** Secondary words over a photo, under a scrim. */
    onGlassMuted: string;
    /** Night under a photo: what shows before the picture loads, and the ground it fades into. */
    photoGround: string;
    /** The lighter navy at the top of the no-photo poster. */
    photoGroundRaised: string;
    onPrimary: string;
    /** Placeholder bars on the dark layer (a trip card loading). */
    placeholderOnDark: string;
    /** Dashed ring for pending states (non-text, 3:1). */
    pending: string;
    /** Primary action fill: Citius blue. */
    primary: string;
    /** Row rules inside a card. */
    rule: string;
    /** Segmented-control track. */
    track: string;
    success: string;
    successSoft: string;
    /** A white pill or the pass card: one step brighter than a raised card. */
    surface: string;
    /** Unmarked headcount tick. */
    tickOff: string;
    warning: string;
    warningSoft: string;
  };
  /**
   * Depth, as React Native `boxShadow` strings (Direction A's material). `raised`: paper cards, a
   * faint ring, a contact shadow and one large soft layer pulled in by a negative spread, tinted
   * by the warm ground. `float`: chrome floating over content (the accessory, the action tray).
   * `photo`: a photo card lifting off the ground.
   */
  elevation: { float: string; photo: string; raised: string };
  /** The face behind each font role, for the theme's script (see `themeForScript`). */
  font: FontSet;
  /** Faces for figures (`tabular` text): Allo with tabular numbers in every script. */
  figures: FigureSet;
  radius: { chip: number; control: number; hero: number; inset: number; surface: number };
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

export interface TypeRole {
  fontFamily?: FontRole;
  fontSize: number;
  fontWeight: "400" | "500" | "600";
  letterSpacing?: number;
  lineHeight: number;
  /**
   * Only display figures and headings are capped, as the platform's own large styles grow less
   * than its small ones (iOS's 28 pt Title 1 reaches 58 pt at AX5, about 2x): past their cap a
   * single word is wider than the screen and breaks mid-word ("Announc/ements"). Body, row and
   * label text scales with Dynamic Type all the way.
   */
  maxFontSizeMultiplier?: number;
  uppercase?: boolean;
}

export interface TypeScale {
  /** The time or amount as a figure: light weight, large (board picks 23, 39, 20). */
  answer: TypeRole;
  body: TypeRole;
  bodyStrong: TypeRole;
  /** A code or reference written out (a Job Card number): mono, not forced to capitals. */
  code: TypeRole;
  display: TypeRole;
  /** A destination filling the screen (the trip's photo on open): the largest serif. */
  hero: TypeRole;
  label: TypeRole;
  meta: TypeRole;
  /** The category line under a title: small mono capitals, never above a title. */
  mono: TypeRole;
  /** A destination's name where it is the subject of the view: over a trip's photo. */
  poster: TypeRole;
  rowTitle: TypeRole;
  secondary: TypeRole;
  section: TypeRole;
  title: TypeRole;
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
 * (Tailwind slate). Stone is the warm neutral of the customer app, night the navy neutral of
 * Connect's dark mode, amber the Citius orange, sage the Citius green, coral the error red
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

/** One embedded face. */
export interface Face {
  /**
   * Android: the family the expo-font plugin registers (object syntax in each app's app.json,
   * copied to `res/font`); Android picks the face inside the family by `weight`.
   */
  family: string;
  /** iOS and web: the PostScript name stored in the file. */
  postScriptName: string;
  weight: "400" | "500" | "600";
}

/**
 * Every face the apps embed at build time (the expo-font plugin in each app's app.json; the web
 * preview loads the same files in `fonts.web.ts`). All are OFL:
 * - Allo 1.2.4 (Josh Puckett, from Inter): the interface. Static OTFs in `packages/ui/fonts/allo`.
 * - Halant (Indian Type Foundry): titles, Latin and Devanagari in one file.
 * - Noto Sans Devanagari: the interface in Hindi and the other Indic languages.
 * - JetBrains Mono: codes.
 * `fonts.test.ts` checks each one against both apps' plugin config and the files themselves.
 */
export const faces = {
  alloMedium: { family: "Allo", postScriptName: "Allo-Medium", weight: "500" },
  alloRegular: { family: "Allo", postScriptName: "Allo-Regular", weight: "400" },
  alloSemiBold: { family: "Allo", postScriptName: "Allo-SemiBold", weight: "600" },
  halantRegular: { family: "Halant", postScriptName: "Halant-Regular", weight: "400" },
  monoMedium: { family: "JetBrainsMono", postScriptName: "JetBrainsMono-Medium", weight: "500" },
  notoMedium: { family: "NotoSansDevanagari", postScriptName: "NotoSansDevanagari-Medium", weight: "500" },
  notoRegular: { family: "NotoSansDevanagari", postScriptName: "NotoSansDevanagari-Regular", weight: "400" },
  notoSemiBold: { family: "NotoSansDevanagari", postScriptName: "NotoSansDevanagari-SemiBold", weight: "600" },
} as const satisfies Record<string, Face>;

/** The font roles a type role draws from. */
export type FontRole = "display" | "mono" | "regular" | "medium" | "semibold";
export type FontSet = Readonly<Record<FontRole, Face>>;
/** The sans roles, the ones that change with the script. */
export type SansRole = "regular" | "medium" | "semibold";
export type FigureSet = Readonly<Record<SansRole, Face>>;

/**
 * Latin: Allo for the interface, Halant Regular for titles (Direction A: big type is light), JetBrains Mono for codes. The same
 * bundled faces on iOS and Android, so both platforms look like the board.
 */
export const latinFonts: FontSet = {
  display: faces.halantRegular,
  medium: faces.alloMedium,
  mono: faces.monoMedium,
  regular: faces.alloRegular,
  semibold: faces.alloSemiBold,
};

/**
 * Indic scripts: React Native has no font fallback list, so the interface face is picked per
 * script. Noto Sans Devanagari matches Allo's stems weight for weight; Halant keeps the titles, as
 * it has Devanagari of its own. Other Indic scripts fall back to the phone's own faces.
 */
export const indicFonts: FontSet = {
  ...latinFonts,
  medium: faces.notoMedium,
  regular: faces.notoRegular,
  semibold: faces.notoSemiBold,
};

/** Numbers and prices stay in Allo, with its tabular figures, in every language. */
export const figureFonts: FigureSet = {
  medium: faces.alloMedium,
  regular: faces.alloRegular,
  semibold: faces.alloSemiBold,
};

/**
 * Colours on the night layer and over photos. They sit on night or on a picture in either
 * appearance, so light and dark share them. Scrims are warm night (Direction A), so a photo's
 * foot darkens toward the stone ground's own temperature instead of turning navy.
 */
const overDark = {
  glass: "rgba(20, 16, 12, 0.38)",
  glassEdge: "rgba(255, 255, 255, 0.24)",
  onDarkAccent: palette.blue[300],
  onDarkSuccess: palette.sage[300],
  onDarkTrack: "rgba(255, 255, 255, 0.18)",
  onDarkWarning: palette.amber[300],
  onGlass: "#ffffff",
  onGlassMuted: "rgba(255, 255, 255, 0.84)",
  photoGround: palette.night[950],
  photoGroundRaised: "#1b2547",
  placeholderOnDark: "rgba(255, 255, 255, 0.14)",
  glassLight: "rgba(255, 255, 255, 0.94)",
  onGlassLight: palette.amber[700],
  onPhotoMuted: "rgba(255, 255, 255, 0.86)",
  onPhotoFaint: "rgba(255, 255, 255, 0.74)",
  photoBase: palette.night[950],
  photoOutline: "rgba(255, 255, 255, 0.45)",
  posterSky: "#1a2a6c",
  posterGlow: "rgba(245, 130, 32, 0.42)",
  posterGlowClear: "rgba(245, 130, 32, 0)",
  scrimTop: "rgba(20, 16, 12, 0.45)",
  scrimSoft: "rgba(20, 16, 12, 0.25)",
  scrimFaint: "rgba(20, 16, 12, 0.05)",
  scrimClear: "rgba(20, 16, 12, 0)",
  scrimFoot: "rgba(20, 16, 12, 0.88)",
  scrimTitle: "rgba(20, 16, 12, 0.66)",
  live: palette.amber[400],
  onLive: "#16181f",
  progressOnPhoto: palette.lime[300],
  progressTrackOnPhoto: "rgba(255, 255, 255, 0.25)",
} as const;

/** The map palette (board pick 16) on stone: cyan water, mint parks, warm blocks, cream roads. */
const mapLight = {
  mapBlock: "#d4cdbf",
  mapCasing: "#e2d7bc",
  mapGround: "#e6e1d6",
  mapPark: "#a9ddb5",
  mapRoad: "#fff7e2",
  mapWater: "#4fc3e8",
} as const;

/** The same map at night: deep water and parks, roads a warm grey line. */
const mapDark = {
  mapBlock: "#232938",
  mapCasing: "#2c2a24",
  mapGround: "#1a1e28",
  mapPark: "#1f4a35",
  mapRoad: "#4a4438",
  mapWater: "#0f4c6b",
} as const;

/**
 * Direction A, "Field guide", light: a warm stone ground (board pick 09's #EAE7E0), raised paper
 * cards, white pills, ink near-black, warm muted, Citius blue only on actions and data, Citius
 * orange for what is live with its dark ink for words, and a warm night for the dark layer. Every
 * text pair is at least 4.5:1 and every mark 3:1 (`tokens.test.ts` measures them).
 */
const fieldLight = {
  ...overDark,
  ...mapLight,
  accent: palette.blue[900],
  accentSoft: "#e2e5ee",
  border: "#d6cfc4",
  card: "#f7f4ef",
  chrome: "rgba(247, 244, 239, 0.94)",
  chromeEdge: "rgba(60, 45, 30, 0.12)",
  controlBorder: "#7a736a",
  danger: "#a3261a",
  dangerSoft: "#f6dfda",
  dark: "#1e1a16",
  darkEdge: "#3a342d",
  darkGlass: "rgba(26, 22, 19, 0.84)",
  darkRaised: "#2c2722",
  glassRim: "rgba(255, 255, 255, 0.55)",
  glassRimEdge: "rgba(255, 255, 255, 0.9)",
  ground: "#ebe7e0",
  ink: "#16181f",
  inset: "#ebe7e0",
  lift: "rgba(60, 45, 30, 0.14)",
  muted: "#5e5952",
  onDark: "#ffffff",
  onDarkMuted: "#d8d2c9",
  onPrimary: "#ffffff",
  pending: "#7a736a",
  primary: palette.blue[900],
  rule: "#dcd5ca",
  success: "#3b6b1e",
  successSoft: "#e3edd5",
  surface: "#ffffff",
  tickOff: "#c9c2b6",
  track: "#f7f4ef",
  warning: palette.amber[700],
  warningSoft: "#f8e4d3",
} as const;

/** Direction A at night: warm near-black stone, light Citius blue for actions, lifted status inks. */
const fieldDark = {
  ...overDark,
  ...mapDark,
  accent: palette.blue[300],
  accentSoft: "#1d2741",
  border: "#3e3832",
  card: "#1e1b17",
  chrome: "rgba(30, 27, 23, 0.94)",
  chromeEdge: "rgba(255, 255, 255, 0.10)",
  controlBorder: "#8a837a",
  danger: palette.coral[300],
  dangerSoft: "#3d1a15",
  dark: "#29241f",
  darkEdge: "#4a433b",
  darkGlass: "rgba(10, 9, 8, 0.8)",
  darkRaised: "#36302a",
  glassRim: "rgba(255, 255, 255, 0.075)",
  glassRimEdge: "rgba(255, 255, 255, 0.13)",
  ground: "#14120f",
  ink: "#f2eee7",
  inset: "#14120f",
  lift: "rgba(0, 0, 0, 0.4)",
  muted: "#b3aca2",
  onDark: "#ffffff",
  onDarkMuted: "#d8d2c9",
  /** In the dark the primary action is a light Citius blue with night text. */
  onPrimary: palette.night[950],
  pending: "#8a837a",
  primary: palette.blue[300],
  rule: "#36312b",
  success: palette.sage[300],
  successSoft: "#22301a",
  surface: "#24201c",
  tickOff: "#4a443d",
  track: "#1e1b17",
  warning: palette.amber[300],
  warningSoft: "#3a2214",
} as const;

const lightElevation = {
  float: "0px 0px 0px 0.5px rgba(60, 45, 30, 0.10), 0px 10px 30px 0px rgba(40, 30, 20, 0.14)",
  photo: "0px 24px 50px -24px rgba(40, 25, 10, 0.55)",
  raised: "0px 0px 0px 1px rgba(60, 45, 30, 0.05), 0px 1px 2px 0px rgba(60, 45, 30, 0.06), 0px 18px 36px -22px rgba(60, 45, 30, 0.28)",
} as const;

const darkElevation = {
  float: "0px 0px 0px 0.5px rgba(255, 255, 255, 0.10), 0px 10px 30px 0px rgba(0, 0, 0, 0.5)",
  photo: "0px 24px 50px -24px rgba(0, 0, 0, 0.7)",
  raised: "0px 0px 0px 1px rgba(255, 255, 255, 0.06), 0px 18px 36px -22px rgba(0, 0, 0, 0.6)",
} as const;

/**
 * The type ramp of Direction A: big type is light. Titles are Halant Regular (screen title 38,
 * a destination on its card 46 and on its photo 64, sections 26); the hero figure, a time or an
 * amount, is Allo Regular at 50; small mono capitals sit only under a title. Each app sets its own
 * body size (the customer app a step larger, for older readers).
 */
function fieldType(body: { body: number; bodyLine: number; labelLine: number; row: number; rowLine: number }): TypeScale {
  return {
    answer: { fontFamily: "regular", fontSize: 50, fontWeight: "400", letterSpacing: -1.5, lineHeight: 56, maxFontSizeMultiplier: 1.5 },
    body: { fontFamily: "regular", fontSize: body.body, fontWeight: "400", lineHeight: body.bodyLine },
    bodyStrong: { fontFamily: "semibold", fontSize: body.body, fontWeight: "600", lineHeight: body.bodyLine },
    code: { fontFamily: "mono", fontSize: 13, fontWeight: "500", lineHeight: 18 },
    display: { fontFamily: "display", fontSize: 38, fontWeight: "400", letterSpacing: -0.5, lineHeight: 42, maxFontSizeMultiplier: 1.6 },
    hero: { fontFamily: "display", fontSize: 64, fontWeight: "400", letterSpacing: -1.2, lineHeight: 70, maxFontSizeMultiplier: 1.2 },
    label: { fontFamily: "medium", fontSize: 13, fontWeight: "500", lineHeight: body.labelLine },
    meta: { fontFamily: "medium", fontSize: 13, fontWeight: "500", lineHeight: 18 },
    mono: { fontFamily: "mono", fontSize: 11, fontWeight: "500", letterSpacing: 0.9, lineHeight: 15, uppercase: true },
    poster: { fontFamily: "display", fontSize: 46, fontWeight: "400", letterSpacing: -0.7, lineHeight: 50, maxFontSizeMultiplier: 1.4 },
    rowTitle: { fontFamily: "semibold", fontSize: body.row, fontWeight: "600", lineHeight: body.rowLine },
    secondary: { fontFamily: "regular", fontSize: 15, fontWeight: "400", lineHeight: 21 },
    section: { fontFamily: "display", fontSize: 26, fontWeight: "400", letterSpacing: -0.2, lineHeight: 30, maxFontSizeMultiplier: 2 },
    title: { fontFamily: "display", fontSize: 28, fontWeight: "400", letterSpacing: -0.4, lineHeight: 32, maxFontSizeMultiplier: 2 },
  };
}

/**
 * Citius Connect, light: Direction A's stone and paper, with staff density (58 pt rows, 44 pt
 * targets, 16 pt body).
 */
export const staffTheme: AppTheme = {
  color: fieldLight,
  density: { field: 52, row: 58 },
  elevation: lightElevation,
  figures: figureFonts,
  font: latinFonts,
  frame: 20,
  minTarget: 44,
  name: "citius-connect",
  radius: { chip: 999, control: 14, hero: 24, inset: 14, surface: 24 },
  scheme: "light",
  type: fieldType({ body: 16, bodyLine: 22, labelLine: 16, row: 16, rowLine: 21 }),
};

/** Citius Connect at night: Direction A's warm night, light Citius blue for actions. */
export const staffDarkTheme: AppTheme = {
  ...staffTheme,
  color: fieldDark,
  elevation: darkElevation,
  name: "citius-connect-dark",
  scheme: "dark",
};

/**
 * The Citius customer app, light: Direction A's stone and paper with the traveller's sizes:
 * 48 pt targets and a body a step larger than the staff app's, because travellers include older
 * readers.
 */
export const customerTheme: AppTheme = {
  color: fieldLight,
  density: { field: 50, row: 60 },
  elevation: lightElevation,
  figures: figureFonts,
  font: latinFonts,
  frame: 20,
  minTarget: 48,
  name: "citius",
  radius: { chip: 999, control: 999, hero: 24, inset: 14, surface: 24 },
  scheme: "light",
  type: fieldType({ body: 17, bodyLine: 24, labelLine: 18, row: 17, rowLine: 23 }),
};

/** The customer app at night: Direction A's warm night. */
export const customerDarkTheme: AppTheme = {
  ...customerTheme,
  color: fieldDark,
  elevation: darkElevation,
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
 * Indic scripts: the interface roles take Noto Sans Devanagari (`indicFonts`), titles keep Halant,
 * and figures stay in Allo. Lines are at least 1.5 times the size (a quarter taller than Latin,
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
    font: indicFonts,
    name: `${theme.name}-indic`,
    type: {
      answer: indic(type.answer),
      body: indic(type.body),
      bodyStrong: indic(type.bodyStrong),
      code: indic(type.code),
      display: indic(type.display),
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
