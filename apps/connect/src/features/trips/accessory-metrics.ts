import { Platform } from 'react-native';

/** The tab accessory's place on screen (board pick 01). */

/** iOS 26 and later draw the accessory natively, in liquid glass. */
export const NATIVE_ACCESSORY = Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) >= 26;
/** The trip card's least height on Today, and its placeholder's. */
export const TRIP_CARD_HEIGHT = 167;
/**
 * The accessory's text stops growing at this multiple of its size, as the tab bar's own labels do:
 * it stays on screen, so past this it would take the page's room.
 */
export const ACCESSORY_TEXT_CAP = 1.4;
/** The title's line and the count's, and the room above and below them. */
const LINES = 21 + 19;
const LINES_ROOM = 8;
/** Two lines fit the system's own accessory up to this text size; its height is not ours to change. */
const TWO_LINES_MAX_SCALE = 1.2;

/** The floating capsule's height: its two lines at the phone's text size, 48 at the default. */
export function accessoryHeight(fontScale: number) {
  return LINES_ROOM + Math.round(LINES * Math.min(Math.max(fontScale, 1), ACCESSORY_TEXT_CAP));
}

/** How many lines of words the system's accessory shows at this text size. */
export function accessoryLines(fontScale: number): 1 | 2 {
  return fontScale > TWO_LINES_MAX_SCALE ? 1 : 2;
}

/** The bus picture (or the orb), the round button, and the space between the bar's parts. */
export const BAR = { gap: 12, glyph: 36, go: 38, left: 8, right: 5 } as const;

/** Without the picture the words keep clear of the bar's round end. */
export const NO_GLYPH_PAD = 12;

/** Words that end the bar keep as clear of its round end as words that start it. */
export const END_PAD = BAR.left + NO_GLYPH_PAD - BAR.right;

/** What the bar has room for. */
export interface BarFit {
  /** The count at the end of a one-line bar. */
  end: boolean;
  glyph: boolean;
  /** The connection's word on the second line. False only while the orb says it instead. */
  note: boolean;
  /** The names are said as a number: "for 5 coaches". */
  short: boolean;
}

/** The least room the connection's word needs to stand whole: at the end of one line, and on the second line beside the count. */
export interface StatusRoom {
  end: number;
  under: number;
}

interface TitleRoom {
  /** The names whole, or for a place, which may be cut, only the time before it. */
  full: number;
  named: boolean;
  short: number | null;
}

/**
 * How the bar makes room for its title, given widths in points. Names never end in dots: the bus
 * picture goes first, then the names become a number, then (in a one-line bar) the count goes. A
 * place may be cut, so it changes nothing (`named` false). `end` is what stands after the title: the
 * round button, or a one-line bar's count (`droppable`), its room at the bar's end included.
 *
 * With no connection (`status`) the picture is the orb, and the bar always shows the orb or the
 * whole word: see `fitOffline`.
 */
export function fitBar(bar: number, title: TitleRoom, end: { droppable: boolean; width: number }, status: StatusRoom | null = null): BarFit {
  const whole: BarFit = { end: true, glyph: true, note: true, short: false };
  if (bar <= 0) return whole;
  if (status) return fitOffline(bar - BAR.left - BAR.right, title, end, status);
  if (!title.named) return whole;
  const steps: BarFit[] = [whole, { ...whole, glyph: false }];
  const short = title.short !== null;
  if (short) steps.push({ ...whole, short }, { ...whole, glyph: false, short });
  if (end.droppable) steps.push({ ...whole, end: false, glyph: false }, { ...whole, end: false, glyph: false, short });
  const fits = (step: BarFit) => holds(titleWidth(title, step.short), wordsRoom(bar - BAR.left - BAR.right, step.glyph, step.end ? end.width : null));
  return steps.find(fits) ?? steps[steps.length - 1]!;
}

/** Half a point of grace: a phone lays text out on whole pixels. */
const holds = (width: number, room: number) => width <= room + 0.5;
const titleWidth = ({ full, short }: TitleRoom, asNumber: boolean) => (asNumber && short !== null ? short : full);
/** What is left for the words between the picture and what ends the bar. */
const wordsRoom = (inside: number, glyph: boolean, end: number | null) => inside - (glyph ? BAR.glyph + BAR.gap : NO_GLYPH_PAD) - (end === null ? END_PAD : end + BAR.gap);

/**
 * The bar with no connection. On one line the orb always stays: the names become a number, then the
 * word at the end goes. On two lines the word stands under the title, so the orb may go to make
 * room, but only where the word is then whole; where it cannot be, the orb stays and the word goes.
 */
function fitOffline(inside: number, title: TitleRoom, end: { droppable: boolean; width: number }, status: StatusRoom): BarFit {
  const ways = title.short === null ? [false] : [false, true];
  if (end.droppable) {
    // A place gives up its own words first, so there the end needs room only for its first word.
    const after = title.named ? end.width : status.end + END_PAD;
    const steps = [true, false].flatMap((shown) => ways.map((short): BarFit => ({ end: shown, glyph: true, note: true, short })));
    return steps.find((step) => holds(titleWidth(title, step.short), wordsRoom(inside, true, step.end ? after : null))) ?? steps[steps.length - 1]!;
  }
  const room = (glyph: boolean) => wordsRoom(inside, glyph, end.width);
  const steps = ways.flatMap((short) => [true, false].map((glyph): BarFit => ({ end: true, glyph, note: true, short })));
  const fit = steps.find((step) => holds(Math.max(titleWidth(title, step.short), status.under), room(step.glyph)));
  if (fit) return fit;
  const whole = holds(status.under, room(false));
  return { end: true, glyph: !whole, note: whole, short: title.short !== null };
}

/** The gap between the tab bar and the capsule, and between the capsule and the orb pill. */
export const DOCK_GAP = 8;
/** iOS's tab bar before 26: only a first guess, until the screen's own safe area is measured. */
const IOS_TAB_BAR = 49;

/**
 * Where the tab bar starts, measured up from the bottom edge of a tab screen's own view, before
 * that view has been measured. Android lays tab screens out above the bar (and the navigation bar,
 * gesture or 3-button), so the bar starts at the screen's edge. iOS runs the screen under the bar,
 * so the bar starts above the home indicator. The measured value replaces this on the first frame.
 */
export function guessBarTop(os: string, bottomInset: number) {
  return os === 'ios' ? bottomInset + IOS_TAB_BAR : 0;
}

/**
 * The bottoms of the floating capsule and the orb pill on a tab screen, from `barTop`: how far
 * above the screen's bottom edge the tab bar starts. The capsule sits one gap above the bar; the
 * pill one gap above the capsule while it shows, else where the capsule would be.
 */
export function dockBottoms(barTop: number, accessoryShown: boolean, fontScale = 1) {
  const accessory = barTop + DOCK_GAP;
  return { accessory, pill: accessoryShown ? accessory + accessoryHeight(fontScale) + DOCK_GAP : accessory };
}

/** Room under a tab screen's last block, past its usual end, so it scrolls clear of the capsule. */
export function accessoryClearance(fontScale = 1) {
  return DOCK_GAP + accessoryHeight(fontScale) + DOCK_GAP;
}
