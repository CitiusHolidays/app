/**
 * All of the apps' type in one place: the faces, their heights, the roles, sizes, line heights and
 * tracking, for the two approved sets.
 * - A: titles in Halant, a light serif; the interface and the large figures in Allo.
 * - B, in reserve: titles and large figures in Poppins, the interface in Inter, as on the website.
 *
 * To change set: change `TYPE_SET`, run `bun run type` in `packages/ui` and make new store builds
 * (faces are embedded at build time, so an over-the-air update cannot change them). `bun run type`
 * writes both apps' font lists and `fonts.web.ts` from this file; `typefaces.test.ts` fails until
 * you do. The licence notices read this file directly.
 */
export type TypeSetName = "A" | "B";
export const TYPE_SET: TypeSetName = "A";

/** What a font file says of its own height, in ems. */
export interface FontHeights {
  /** Above and below the baseline: the font's own line, which the phones lay lines out by. */
  ascent: number;
  descent: number;
  /** The capitals' height. */
  cap: number;
  /** How far its tallest and lowest marks really draw, Hindi syllables included (title faces only). */
  inkBottom?: number;
  inkTop?: number;
  /** How far its marks draw past the start and the end of a line (the tail of "महाराष्ट्र"). */
  inkLeft?: number;
  inkRight?: number;
}

/**
 * Every family either set can use. All are under the SIL Open Font License 1.1; `licence` is the
 * file, from the repo's root, that says so. `family` is the name the expo-font plugin registers on
 * Android (object syntax in each app's app.json).
 *
 * Halant is our own copy with one change, made by `bun run type`: its line is 1000 up and 340 down
 * instead of 1089 and 486, which puts its capitals in the middle of a line, like the other faces.
 */
export const families = {
  allo: {
    family: "Allo",
    heights: { ascent: 0.96875, cap: 0.7275, descent: 0.2412 },
    licence: "packages/ui/fonts/allo/OFL.txt",
    name: "Allo",
  },
  halant: {
    family: "Halant",
    heights: { ascent: 1, cap: 0.66, descent: 0.34, inkBottom: 0.59, inkLeft: 0.1, inkRight: 0.24, inkTop: 1.03 },
    licence: "packages/ui/fonts/halant/OFL.txt",
    name: "Halant",
  },
  inter: {
    family: "Inter",
    heights: { ascent: 0.96875, cap: 0.7275, descent: 0.2412 },
    licence: "node_modules/@expo-google-fonts/inter/LICENSE_FONT",
    name: "Inter",
  },
  mono: {
    family: "JetBrainsMono",
    heights: { ascent: 1.02, cap: 0.73, descent: 0.3 },
    licence: "node_modules/@expo-google-fonts/jetbrains-mono/LICENSE_FONT",
    name: "JetBrains Mono",
  },
  noto: {
    family: "NotoSansDevanagari",
    heights: { ascent: 0.896, cap: 0.622, descent: 0.408 },
    licence: "node_modules/@expo-google-fonts/noto-sans-devanagari/LICENSE_FONT",
    name: "Noto Sans Devanagari",
  },
  poppins: {
    family: "Poppins",
    heights: { ascent: 1.05, cap: 0.701, descent: 0.35, inkBottom: 0.75, inkLeft: 0.06, inkRight: 0.22, inkTop: 1.1 },
    licence: "node_modules/@expo-google-fonts/poppins/LICENSE_FONT",
    name: "Poppins",
  },
} as const satisfies Record<string, { family: string; heights: FontHeights; licence: string; name: string }>;
export type FamilyKey = keyof typeof families;

/** One embedded face. */
export interface Face {
  /** Android picks the face inside the family by `weight`. */
  family: string;
  /** The font file, from the repo's root. */
  file: string;
  /** Its entry in `families`. */
  from: FamilyKey;
  /** iOS and web: the PostScript name stored in the file. */
  postScriptName: string;
  weight: "400" | "500" | "600";
}

const face = (from: FamilyKey, postScriptName: string, weight: Face["weight"], file: string): Face => ({
  family: families[from].family,
  file,
  from,
  postScriptName,
  weight,
});
const google = "node_modules/@expo-google-fonts";

/** Every face either set can use, in the order the font lists name them. */
export const faces = {
  alloRegular: face("allo", "Allo-Regular", "400", "packages/ui/fonts/allo/Allo-Regular.otf"),
  alloMedium: face("allo", "Allo-Medium", "500", "packages/ui/fonts/allo/Allo-Medium.otf"),
  alloSemiBold: face("allo", "Allo-SemiBold", "600", "packages/ui/fonts/allo/Allo-SemiBold.otf"),
  interRegular: face("inter", "Inter-Regular", "400", `${google}/inter/400Regular/Inter_400Regular.ttf`),
  interMedium: face("inter", "Inter-Medium", "500", `${google}/inter/500Medium/Inter_500Medium.ttf`),
  interSemiBold: face("inter", "Inter-SemiBold", "600", `${google}/inter/600SemiBold/Inter_600SemiBold.ttf`),
  halantRegular: face("halant", "Halant-Regular", "400", "packages/ui/fonts/halant/Halant-Regular.ttf"),
  poppinsSemiBold: face("poppins", "Poppins-SemiBold", "600", `${google}/poppins/600SemiBold/Poppins_600SemiBold.ttf`),
  notoRegular: face("noto", "NotoSansDevanagari-Regular", "400", `${google}/noto-sans-devanagari/400Regular/NotoSansDevanagari_400Regular.ttf`),
  notoMedium: face("noto", "NotoSansDevanagari-Medium", "500", `${google}/noto-sans-devanagari/500Medium/NotoSansDevanagari_500Medium.ttf`),
  notoSemiBold: face("noto", "NotoSansDevanagari-SemiBold", "600", `${google}/noto-sans-devanagari/600SemiBold/NotoSansDevanagari_600SemiBold.ttf`),
  monoMedium: face("mono", "JetBrainsMono-Medium", "500", `${google}/jetbrains-mono/500Medium/JetBrainsMono_500Medium.ttf`),
} satisfies Record<string, Face>;

/** The font roles a type role draws from. `figure` is the one big time or count. */
export type FontRole = "display" | "figure" | "mono" | "regular" | "medium" | "semibold";
export type FontSet = Readonly<Record<FontRole, Face>>;
/** The roles that have a face for `tabular` text. */
export type FigureRole = "figure" | "regular" | "medium" | "semibold";
export type FigureSet = Readonly<Record<FigureRole, Face>>;

export interface TypeRole {
  fontFamily: FontRole;
  fontSize: number;
  fontWeight: Face["weight"];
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
  /** @deprecated The same as `figure`; goes with slice 2d. */
  answer: TypeRole;
  body: TypeRole;
  bodyStrong: TypeRole;
  /** A code or reference written out (a Job Card number): mono, not forced to capitals. */
  code: TypeRole;
  /** "Day 3", on one line: the title face at the figure's size. */
  dayTitle: TypeRole;
  /** The screen's title. */
  display: TypeRole;
  /** The one big time or count, read at a glance. */
  figure: TypeRole;
  /** A destination filling the screen, on one line: the largest title. */
  hero: TypeRole;
  label: TypeRole;
  meta: TypeRole;
  /** @deprecated The category line under a title in small mono capitals; goes with slice 2d. */
  mono: TypeRole;
  /** @deprecated A destination's name over its photo; goes with slice 2d. */
  poster: TypeRole;
  rowTitle: TypeRole;
  secondary: TypeRole;
  /** A section's heading. */
  section: TypeRole;
  /** A trip's or a card's name. */
  title: TypeRole;
}

/** A size and its line height, in points. */
type Step = readonly [size: number, line: number];

interface TypeSet {
  /** Tabular text (numbers, prices), the same faces in every language. */
  figures: FigureSet;
  /** English and the other Latin scripts. */
  latin: FontSet;
  /**
   * Hindi and the other Indic languages: React Native has no font fallback list, so the interface
   * face is picked per script. The title faces have Devanagari of their own. Other Indic scripts
   * fall back to the phone's own faces.
   */
  indic: FontSet;
  steps: Record<"dayTitle" | "display" | "figure" | "head" | "hero" | "poster", Step>;
  /** Sizes one screen sets for itself over a role (see `typeSteps`). */
  overrides: { bandCount: Step; fraction: number; longName: Step; passName: Step };
  /** Letter-spacing in ems, by face: small type is spaced by the font itself. */
  tracking: { figure: number; text: number; title: number };
}

const NOTO = { medium: faces.notoMedium, regular: faces.notoRegular, semibold: faces.notoSemiBold };
const ALLO = { medium: faces.alloMedium, regular: faces.alloRegular, semibold: faces.alloSemiBold };
const INTER = { medium: faces.interMedium, regular: faces.interRegular, semibold: faces.interSemiBold };

export const typeSets: Record<TypeSetName, TypeSet> = {
  A: {
    figures: { ...ALLO, figure: faces.alloRegular },
    indic: { ...NOTO, display: faces.halantRegular, figure: faces.notoRegular, mono: faces.monoMedium },
    latin: { ...ALLO, display: faces.halantRegular, figure: faces.alloRegular, mono: faces.monoMedium },
    steps: { dayTitle: [50, 50], display: [40, 44], figure: [50, 56], head: [28, 32], hero: [64, 64], poster: [46, 50] },
    overrides: { bandCount: [48, 60], fraction: 30, longName: [32, 36], passName: [42, 46] },
    tracking: { figure: -0.03, text: 0, title: -0.012 },
  },
  B: {
    figures: { ...INTER, figure: faces.poppinsSemiBold },
    indic: { ...NOTO, display: faces.poppinsSemiBold, figure: faces.poppinsSemiBold, mono: faces.monoMedium },
    latin: { ...INTER, display: faces.poppinsSemiBold, figure: faces.poppinsSemiBold, mono: faces.monoMedium },
    steps: { dayTitle: [44, 44], display: [34, 44], figure: [44, 50], head: [23, 29], hero: [56, 64], poster: [40, 46] },
    overrides: { bandCount: [41, 53], fraction: 26, longName: [27, 35], passName: [36, 46] },
    tracking: { figure: -0.015, text: -0.014, title: -0.03 },
  },
};

/** The set in use. */
export const typeSet = typeSets[TYPE_SET];

const tracked = ([fontSize, lineHeight]: Step) => ({ fontSize, letterSpacing: Math.round(typeSet.tracking.title * fontSize * 100) / 100, lineHeight });
const [passSize, passLine] = typeSet.overrides.passName;
const [photoSize, photoLine] = typeSet.steps.poster;

/** Text styles for the few places that set a size over their role's own. */
export const typeSteps = {
  /** Connect: the count on the night band, in the title face. */
  bandCount: tracked(typeSet.overrides.bandCount),
  /** Connect: the paise after an amount set as a `figure`. */
  fraction: { fontSize: typeSet.overrides.fraction },
  /** Connect: a long trip name on its cover, a size under `display`. */
  longName: tracked(typeSet.overrides.longName),
  /** Customer: the destination on a pass. No tracking of its own: spaced letters break Hindi. */
  passName: { fontSize: passSize, lineHeight: passLine },
  /** Customer: the destination over a trip's photo, as its loading bars size it. */
  photoName: { fontSize: photoSize, lineHeight: photoLine },
};

/** The sizes each app sets for itself: the customer app reads a step larger, for older readers. */
export interface BodySizes {
  body: Step;
  /** The line of a label, 13 points in both apps. */
  labelLine: number;
  row: Step;
}

/** Every type role of one set, at one app's body size. */
export function typeScale(set: TypeSet, sizes: BodySizes): TypeScale {
  const role = (fontFamily: FontRole, [fontSize, lineHeight]: Step, tracking: number, maxFontSizeMultiplier?: number): TypeRole => ({
    fontFamily,
    fontSize,
    fontWeight: set.latin[fontFamily].weight,
    letterSpacing: tracking ? Math.round(tracking * fontSize * 100) / 100 : undefined,
    lineHeight,
    maxFontSizeMultiplier,
  });
  const { steps, tracking } = set;
  const title = (step: Step, cap: number) => role("display", step, tracking.title, cap);
  const text = (font: "medium" | "regular" | "semibold", step: Step) => role(font, step, tracking.text);
  const figure = role("figure", steps.figure, tracking.figure, 1.5);
  return {
    answer: figure,
    body: text("regular", sizes.body),
    bodyStrong: text("semibold", sizes.body),
    code: role("mono", [13, 18], 0),
    dayTitle: title(steps.dayTitle, 1.5),
    display: title(steps.display, 1.5),
    figure,
    hero: title(steps.hero, 1.2),
    label: text("medium", [13, sizes.labelLine]),
    meta: text("medium", [13, 18]),
    mono: { ...role("mono", [11, 15], 0), letterSpacing: 0.9, uppercase: true },
    poster: title(steps.poster, 1.4),
    rowTitle: text("semibold", sizes.row),
    secondary: text("regular", [15, 21]),
    // At 1.85 times, "Announcements" still fits one line of a 390-point phone; at 2 it broke in two.
    section: title(steps.head, 1.85),
    title: title(steps.head, 2),
  };
}

export type AppName = "connect" | "customer";

/** The faces an app embeds with a set, in list order. Only the customer app speaks Hindi. */
export function embeddedFaces(app: AppName, set: TypeSet = typeSet): Face[] {
  const used = new Set<Face>([...Object.values(set.latin), ...Object.values(set.figures), ...(app === "customer" ? Object.values(set.indic) : [])]);
  return Object.values(faces).filter((entry) => used.has(entry));
}

/** The families those faces come from, in list order. */
export function embeddedFamilies(app: AppName, set: TypeSet = typeSet): FamilyKey[] {
  return [...new Set(embeddedFaces(app, set).map((entry) => entry.from))];
}
