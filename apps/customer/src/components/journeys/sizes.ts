import { lineCount, lineWidth } from './name-width';
import { WINDOW } from './window-art';

/** What the next trip's window keeps at the screen's edge: its near side, with its name under it. */
const NEXT_SHOWS = 112;
/** From one window's left edge to the next one's, in units. */
const PITCH = 290 / 7;
/** How far a window's own soft edge reaches left of its place, in units. */
const OUTSET = 3.57;
/** Where the moulding you can see starts, below the top of the picture, and how far above its foot the words stand. */
const CLEAR = 6.3;
/** A phone shorter than this has smaller windows and no name under the next one. */
const SHORT = 700;

/**
 * Journeys' sizes from the screen, shared by the windows, the loading screen and the states with a
 * lone window, so a screen loading is the size of the one it becomes. All in points.
 * - unit: 7 at most (a window 364 x 490); less on a narrow phone, so the next trip still shows.
 * - pitch: from one trip to the next. outset: how far a window is drawn left of its place.
 * - lift: how far the windows start above the end of the title's block, behind which they are clear.
 * - words: how far up into the window's picture its words start.
 */
export function windowSizes({ height, large, width }: { height: number; large: boolean; width: number }) {
  const short = height < SHORT;
  const unit = large ? 4.8 : short ? 5 : Math.min(7, (width - NEXT_SHOWS) / PITCH);
  return {
    height: unit * WINDOW.height,
    lift: unit * (short || large ? 6.2 : 7),
    nextNamed: !short && !large,
    outset: unit * OUTSET,
    pitch: Math.round(unit * PITCH),
    short,
    unit,
    words: large ? 28 : unit * CLEAR,
  };
}

/** How far a place's name under its window grows with the phone's text. */
export const NAME_SCALE = 1.4;

/** A name's size on one line, then on two, largest first. The last is used however long the name is. */
const ONE_LINE = 48;
const TWO_LINES = { least: 28, most: 40 } as const;
/** Smaller still, only for a name with a word too long for the screen at 28. */
const LONG_WORD = [24, 20] as const;
/** The next trip's name, which shrinks a little before it ends in dots. */
const NEXT_NAME = [27, 25, 23, 20] as const;

/**
 * The size of a place's name under its window: 48 on one line, else the largest from 40 down to 28
 * that takes two lines and breaks no word (a longer one takes 28 and as many lines as it needs). `scale` is how far the phone's text size grows it.
 */
export function nameSize(name: string, room: number, scale: number, plane = 0): { lines: 1 | 2; size: number } {
  const grown = Math.min(scale, NAME_SCALE);
  const lines = (size: number) => lineCount(name, (room - plane) / (size * grown));
  if (lines(ONE_LINE) === 1) return { lines: 1, size: ONE_LINE };
  let size: number = TWO_LINES.most;
  while (size > TWO_LINES.least && (lines(size) ?? 3) > 2) size -= 1;
  if (lines(size) === null) size = LONG_WORD.find((step) => lines(step) !== null) ?? LONG_WORD[1];
  return { lines: 2, size };
}

/** The size of the next trip's name in the room it has. */
export function nextNameSize(name: string, room: number, scale: number) {
  return NEXT_NAME.find((size) => lineWidth(name) * size * scale <= room) ?? NEXT_NAME[3];
}

/**
 * The first of the two windows drawn from the large pictures, for how far the row has moved (in
 * windows). Between two trips three windows touch the screen for a moment; the two that show
 * most are the large ones, and the third is drawn from the small pictures while it passes.
 */
export function firstLarge(at: number) {
  'worklet';
  return Math.max(0, Math.floor(at + 0.14));
}

/**
 * How a window is drawn, with the first large one at `first` and the row having been as far as
 * `furthest`: large, small, or not at all. The one after the large ones is drawn ahead of being
 * seen, and a window drawn once stays, so sliding back finds it whole.
 */
export function windowDraws(index: number, first: number, furthest: number): 'large' | 'small' | null {
  if (index === first || index === first + 1) return 'large';
  return index <= Math.max(first, furthest) + 2 ? 'small' : null;
}

/** How clearly a trip's words show, `at` windows from the front: gone well before the next one's arrive. */
export function wordsOpacity(at: number) {
  'worklet';
  return Math.min(1, Math.max(0, at >= 0 ? 1 - at * 2.2 : 1 + at * 2.6));
}

/**
 * The trip whose words take touches, for how far the row has moved: the one whose words show, or
 * none (-1) while they change over. Words faded out are still there to a finger on Android.
 */
export function wordsAt(at: number) {
  'worklet';
  const index = Math.floor(at);
  if (wordsOpacity(at - index) > 0) return index;
  return wordsOpacity(at - index - 1) > 0 ? index + 1 : -1;
}

/** How clearly the small name under a window to come shows. */
export function nextNameOpacity(at: number) {
  'worklet';
  return at < 0 ? Math.min(1, Math.max(0, -at * 2.6 - 0.6)) : 0;
}

/** A day's own little window, and the space to the next. */
export const DAY = 8;
export const DAY_GAP = 4;

/** How many days fit side by side in `room` points. */
export const daysThatFit = (room: number) => Math.floor((room + DAY_GAP) / (DAY + DAY_GAP));

/** The height of the invite's trip pass photo window, more only where its words need it, and of its loading placeholder. */
export const TRIP_PASS_WINDOW = 240;
