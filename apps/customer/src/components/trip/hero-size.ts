/** How much of the sheet shows under the poster hero, so the page reads as scrollable. */
const PEEK = 96;

/**
 * The trip hero's height, shared by the trip screen and the card that grows into it, so the
 * card lands exactly on the hero: the poster (board pick 09) fills the first screen, less a peek
 * of the sheet.
 */
export function heroHeight(screenHeight: number) {
  return Math.round(screenHeight - PEEK);
}

/** How far below the status bar the hero's first piece (the back button) sits at rest; it is `space.sm`. */
export const HERO_TOP_GAP = 8;

/** The header's name, in the sizes it may take, largest first. */
export type HeroNameSize = 'hero' | 'display' | 'title';

/** About how wide a letter of the title face draws, in ems, marks over and under a letter taking none. */
function letterWidth(letter: string) {
  if (/\p{Mn}/u.test(letter)) return 0;
  if (/[iljIJ.,'’\p{Mc}]/u.test(letter)) return 0.28;
  if (/[ftr\s]/.test(letter)) return 0.34;
  if (/[mwMW]/.test(letter)) return 0.82;
  return /[\p{Lu}\p{Script=Devanagari}]/u.test(letter) ? 0.64 : 0.52;
}

const wordWidth = (words: string) => [...words].reduce((sum, letter) => sum + letterWidth(letter), 0);

/**
 * The size a place's name is set in: the largest that keeps it on one line beside its plane, else
 * the next on two lines, else the smallest. A size at which its longest word would break is never
 * chosen while a smaller one is left. `drawn` is each size as it draws at the phone's text size.
 */
export function heroNameSize(name: string, room: number, drawn: Record<Exclude<HeroNameSize, 'title'>, number>, plane = 0): HeroNameSize {
  const whole = wordWidth(name);
  if (whole * drawn.hero + plane <= room) return 'hero';
  const longest = Math.max(...name.split(/\s+/).map(wordWidth));
  // Two lines are never both full: a line ends at a word.
  const twoLines = whole * drawn.display <= 2 * room - longest * drawn.display * 0.5;
  return twoLines && longest * drawn.display + plane <= room ? 'display' : 'title';
}

/** A face beside the party's names, inside its ring. */
export const HERO_FACE = 30;

/** Room under the trip sheet's content so its last block clears either action layer. */
export const ACTIONS_CLEARANCE = 120;

/** The disc under Back turns solid over this many points, before the first word reaches it. */
const SOLID_OVER = 24;

/**
 * How solid the disc under the page's Back is, 0 to 1: glass over the photo alone, and wholly solid
 * by the time the first of the header's words, `wordsTop` down the header, comes under its foot
 * (`backFoot` down the screen). Before the words have been laid out it is glass (UI thread).
 */
export function backSolid(scrollY: number, wordsTop: number, backFoot: number) {
  'worklet';
  if (wordsTop <= 0) return 0;
  return Math.min(1, Math.max(0, (scrollY - (wordsTop - backFoot - SOLID_OVER)) / SOLID_OVER));
}

/** How far in the compact bar is, 0 to 1: over the last points before the sheet reaches the clock (UI thread). */
export function barIn(scrollY: number, sheetTop: number) {
  'worklet';
  return sheetTop > 0 ? Math.min(1, Math.max(0, (scrollY - (sheetTop - 48)) / 48)) : 0;
}
