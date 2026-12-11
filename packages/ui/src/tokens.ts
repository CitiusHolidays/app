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
    border: string;
    /** Resting card fill, one step lighter than the ground. */
    card: string;
    controlBorder: string;
    danger: string;
    dangerSoft: string;
    /** Floating dark layer: the action tray and the profile card. */
    dark: string;
    /** Edge of a raised element on the dark layer (an avatar on the profile card). */
    darkEdge: string;
    /** A raised element on the dark layer (an avatar on the profile card). */
    darkRaised: string;
    /** Frosted round control over a photo (the Back button on a trip's hero). */
    glass: string;
    /** Edge of a glass control over a photo. */
    glassEdge: string;
    ground: string;
    ink: string;
    /** Inset panel inside a card. */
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
    /** Progress over a photo: the trip's days gone (Citius lime) on a faint track. */
    progressOnPhoto: string;
    progressTrackOnPhoto: string;
    /** The day-plan panel, in the map palette of board pick 16: water, parks, roads, blocks. */
    mapWater: string;
    mapPark: string;
    mapRoad: string;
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
    /** Primary action fill: near-black. */
    primary: string;
    /** Row rules inside a card, one step lighter than card edges. */
    rule: string;
    /** Segmented-control track. */
    track: string;
    success: string;
    successSoft: string;
    surface: string;
    /** Unmarked headcount tick. */
    tickOff: string;
    warning: string;
    warningSoft: string;
  };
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
  answer: TypeRole;
  body: TypeRole;
  bodyStrong: TypeRole;
  display: TypeRole;
  label: TypeRole;
  meta: TypeRole;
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
  halantSemiBold: { family: "Halant", postScriptName: "Halant-SemiBold", weight: "600" },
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
 * Latin: Allo for the interface, Halant SemiBold for titles, JetBrains Mono for codes. The same
 * bundled faces on iOS and Android, so both platforms look like the board.
 */
export const latinFonts: FontSet = {
  display: faces.halantSemiBold,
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
 * appearance, so light and dark share them.
 */
const overDark = {
  darkEdge: "#2b3352",
  darkRaised: "#1a2035",
  glass: "rgba(11, 16, 38, 0.45)",
  glassEdge: "rgba(255, 255, 255, 0.35)",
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
  onPhotoMuted: "rgba(255, 255, 255, 0.82)",
  onPhotoFaint: "rgba(255, 255, 255, 0.7)",
  photoBase: palette.night[950],
  posterSky: "#1a2a6c",
  posterGlow: "rgba(245, 130, 32, 0.28)",
  posterGlowClear: "rgba(245, 130, 32, 0)",
  scrimTop: "rgba(11, 16, 38, 0.55)",
  scrimSoft: "rgba(11, 16, 38, 0.25)",
  scrimFaint: "rgba(11, 16, 38, 0.05)",
  scrimClear: "rgba(11, 16, 38, 0)",
  scrimFoot: "rgba(11, 16, 38, 0.94)",
  scrimTitle: "rgba(11, 16, 38, 0.68)",
  live: palette.amber[400],
  progressOnPhoto: palette.lime[300],
  progressTrackOnPhoto: "rgba(255, 255, 255, 0.22)",
} as const;

/** The map palette (board pick 16) on paper: cyan water, mint parks, cream roads, blue-grey blocks. */
const mapLight = {
  mapBlock: "#c9d3e3",
  mapGround: "#dfe5ee",
  mapPark: "#8fd0a6",
  mapRoad: "#f4ecd6",
  mapWater: "#5cc8ec",
} as const;

/** The same map at night: deep water and parks, roads a warm grey line. */
const mapDark = {
  mapBlock: "#252b3a",
  mapGround: "#1a1f2b",
  mapPark: "#1f4a35",
  mapRoad: "#4a4438",
  mapWater: "#155a78",
} as const;

/**
 * Dark grounds (board pick 44: a dark blueprint of near-black ground, light grey text, a subtle
 * grey, small steps between layers). Each app keeps its own temperature: Connect's dark is navy,
 * from Citius night, for night transfers; the customer app's is warm, from stone. Layers step up in
 * lightness (ground < card < inset) instead of using shadows.
 */
const darkNavy = {
  border: "#2b303d",
  card: "#161a26",
  controlBorder: "#7a808f",
  dark: "#202531",
  darkEdge: "#3b4254",
  darkRaised: "#2b3140",
  ground: "#0c101b",
  ink: "#e6edfe",
  inset: "#1e232f",
  muted: "#a7aebe",
  pending: "#7a808f",
  rule: "#212632",
  tickOff: "#454a58",
} as const;

const darkWarm = {
  border: "#33302b",
  card: "#1d1a16",
  controlBorder: "#847f7b",
  dark: "#282521",
  darkEdge: "#46413b",
  darkRaised: "#35312c",
  ground: "#13100c",
  ink: "#f1ece6",
  inset: "#26221e",
  muted: "#b2ada8",
  pending: "#847f7b",
  rule: "#292622",
  tickOff: "#4e4a45",
} as const;

/** Status and brand colours in the dark: light steps on dark tints, so text keeps 4.5:1. */
const darkStatus = {
  accent: palette.blue[300],
  accentSoft: "#18274b",
  danger: palette.coral[300],
  dangerSoft: "#451914",
  lift: "rgba(0, 0, 0, 0.32)",
  onDark: "#ffffff",
  onDarkMuted: palette.slate[300],
  /** In the dark the primary action is a light Citius blue with night text. */
  onPrimary: palette.night[950],
  primary: palette.blue[300],
  success: palette.sage[300],
  successSoft: "#1e2e14",
  warning: palette.amber[300],
  warningSoft: "#401f0a",
} as const;

/**
 * Citius Connect, light: the website's slate on a cool ground, white cards, Citius blue for
 * primary actions and data, night for the dark tray and profile card, and the website's
 * account-shell success and gold for status. Every text pair is at least 4.5:1 and every mark 3:1
 * (`tokens.test.ts` measures them). Type: see `latinFonts`.
 */
export const staffTheme: AppTheme = {
  color: {
    accent: palette.blue[900],
    accentSoft: palette.blue[50],
    border: palette.slate[200],
    card: "#ffffff",
    controlBorder: palette.slate[500],
    danger: palette.coral[700],
    dangerSoft: palette.coral[50],
    ...overDark,
    ...mapLight,
    dark: palette.night[950],
    ground: "#f0f2f4",
    ink: palette.slate[900],
    inset: palette.slate[50],
    lift: "rgba(0, 0, 0, 0.08)",
    muted: citius.muted,
    onDark: "#ffffff",
    onDarkMuted: palette.slate[300],
    onPrimary: "#ffffff",
    pending: palette.slate[500],
    primary: palette.blue[900],
    rule: "#edf0f4",
    success: palette.sage[700],
    successSoft: "#ecf6e3",
    surface: "#ffffff",
    tickOff: palette.slate[300],
    track: palette.slate[200],
    warning: palette.amber[700],
    warningSoft: "#ffeee4",
  },
  density: { field: 52, row: 60 },
  figures: figureFonts,
  font: latinFonts,
  frame: 20,
  minTarget: 44,
  name: "citius-connect",
  radius: { chip: 999, control: 14, hero: 24, inset: 16, surface: 20 },
  scheme: "light",
  type: {
    answer: { fontFamily: "semibold", fontSize: 44, fontWeight: "600", letterSpacing: -0.9, lineHeight: 48, maxFontSizeMultiplier: 1.5 },
    body: { fontFamily: "regular", fontSize: 16, fontWeight: "400", lineHeight: 22 },
    bodyStrong: { fontFamily: "semibold", fontSize: 16, fontWeight: "600", lineHeight: 22 },
    display: { fontFamily: "display", fontSize: 32, fontWeight: "600", letterSpacing: -0.5, lineHeight: 38, maxFontSizeMultiplier: 1.6 },
    label: { fontFamily: "medium", fontSize: 13, fontWeight: "500", lineHeight: 16 },
    meta: { fontFamily: "medium", fontSize: 13, fontWeight: "500", lineHeight: 18 },
    mono: { fontFamily: "mono", fontSize: 12, fontWeight: "500", letterSpacing: 0.6, lineHeight: 16, uppercase: true },
    poster: { fontFamily: "display", fontSize: 44, fontWeight: "600", letterSpacing: -0.6, lineHeight: 48, maxFontSizeMultiplier: 1.4 },
    rowTitle: { fontFamily: "semibold", fontSize: 17, fontWeight: "600", lineHeight: 22 },
    secondary: { fontFamily: "regular", fontSize: 15, fontWeight: "400", lineHeight: 20 },
    section: { fontFamily: "semibold", fontSize: 20, fontWeight: "600", lineHeight: 24, maxFontSizeMultiplier: 2 },
    title: { fontFamily: "display", fontSize: 28, fontWeight: "600", letterSpacing: -0.4, lineHeight: 34, maxFontSizeMultiplier: 2 },
  },
};

/** Citius Connect at night: navy grounds from Citius night, light Citius blue for actions. */
export const staffDarkTheme: AppTheme = {
  ...staffTheme,
  color: { ...staffTheme.color, ...darkNavy, ...darkStatus, ...mapDark, surface: darkNavy.card, card: darkNavy.card, track: darkNavy.inset },
  name: "citius-connect-dark",
  scheme: "dark",
};

/**
 * The Citius customer app, light, from the website's Customer Travel Account (`.account-shell`):
 * warm paper ground (stone-50), white cards, public ink, warm muted, Citius blue for the primary
 * action, night for the trip hero, orange-ink for attention and the account success for confirmed
 * states. Targets are 48pt; body type is a step larger than the staff app's because travellers
 * include older readers.
 */
export const customerTheme: AppTheme = {
  color: {
    accent: palette.blue[900],
    accentSoft: palette.blue[50],
    border: palette.stone[200],
    card: "#ffffff",
    controlBorder: palette.stone[600],
    danger: palette.coral[700],
    dangerSoft: palette.coral[50],
    ...overDark,
    ...mapLight,
    dark: palette.night[950],
    ground: palette.stone[50],
    ink: palette.slate[900],
    inset: "#f7f4ee",
    lift: "rgba(0, 0, 0, 0.08)",
    muted: palette.stone[700],
    onDark: "#ffffff",
    onDarkMuted: palette.slate[300],
    onPrimary: "#ffffff",
    pending: palette.stone[500],
    primary: palette.blue[900],
    rule: "#efeae1",
    success: palette.sage[700],
    successSoft: "#ecf6e3",
    surface: "#ffffff",
    tickOff: palette.stone[300],
    track: "#efeae1",
    warning: palette.amber[700],
    warningSoft: "#ffeee4",
  },
  density: { field: 50, row: 60 },
  figures: figureFonts,
  font: latinFonts,
  frame: 20,
  minTarget: 48,
  name: "citius",
  radius: { chip: 999, control: 999, hero: 28, inset: 14, surface: 20 },
  scheme: "light",
  type: {
    answer: { fontFamily: "semibold", fontSize: 34, fontWeight: "600", letterSpacing: -0.7, lineHeight: 40, maxFontSizeMultiplier: 1.5 },
    body: { fontFamily: "regular", fontSize: 17, fontWeight: "400", lineHeight: 24 },
    bodyStrong: { fontFamily: "semibold", fontSize: 17, fontWeight: "600", lineHeight: 24 },
    display: { fontFamily: "display", fontSize: 34, fontWeight: "600", letterSpacing: -0.5, lineHeight: 40, maxFontSizeMultiplier: 1.6 },
    label: { fontFamily: "medium", fontSize: 13, fontWeight: "500", lineHeight: 18 },
    meta: { fontFamily: "medium", fontSize: 13, fontWeight: "500", lineHeight: 18 },
    mono: { fontFamily: "mono", fontSize: 12, fontWeight: "500", letterSpacing: 0.6, lineHeight: 16, uppercase: true },
    poster: { fontFamily: "display", fontSize: 46, fontWeight: "600", letterSpacing: -0.6, lineHeight: 50, maxFontSizeMultiplier: 1.4 },
    rowTitle: { fontFamily: "semibold", fontSize: 17, fontWeight: "600", lineHeight: 24 },
    secondary: { fontFamily: "regular", fontSize: 15, fontWeight: "400", lineHeight: 21 },
    section: { fontFamily: "semibold", fontSize: 20, fontWeight: "600", lineHeight: 26, maxFontSizeMultiplier: 2 },
    title: { fontFamily: "display", fontSize: 28, fontWeight: "600", letterSpacing: -0.4, lineHeight: 34, maxFontSizeMultiplier: 2 },
  },
};

/** The customer app at night: warm near-black grounds from stone, light Citius blue for actions. */
export const customerDarkTheme: AppTheme = {
  ...customerTheme,
  color: { ...customerTheme.color, ...darkWarm, ...darkStatus, ...mapDark, surface: darkWarm.card, card: darkWarm.card, track: darkWarm.inset },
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
      display: indic(type.display),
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
