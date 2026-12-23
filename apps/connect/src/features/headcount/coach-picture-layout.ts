import { PER_STEPS, tickFill } from './tick-layout';

/**
 * The coach picture's sums. Lengths are in units of the drawn coach, which is 40 across and 112
 * nose to tail with 42 seats: ten rows of four, then two seats by the back door.
 */

/** The most travellers a coach is drawn for: one seat each. Above it, bars. */
export const COACH_SEATS = 42;
const COACH_ACROSS = 40;
const COACH_LENGTH = 112;

/** The part of a group the picture needs. */
export interface CoachCount {
  /** Travellers marked here. Seats and bars light from the front: how many, never who. */
  here: number;
  total: number;
}

/** From one row of seats to the next, and where the first row starts. */
const ROW = 7.55;
const FRONT = 19.95;
/** Where one, two and three seats of a row end, across the coach. */
const SEAT_ENDS = [0, 13.05, 20, 26.95] as const;
/** The last row's picture: how long it is, and how much of it lies in front of its row. */
const LAST_LENGTH = 19;
const LAST_HEAD = 2.5;
/** The back end's picture starts here; behind `END_CUT` it is the only floor and shadow. */
const END_TOP = 80;
const END_CUT = 94;
/** Up to this many travellers the coach is shorter, with its back end moved up. */
const SHORT_UP_TO = 30;
const ROWS = 11;

const rowsOf = (total: number) => (total > SHORT_UP_TO ? ROWS : Math.max(3, Math.ceil((total + 2) / 4)));

/** How far a short coach's back end is moved up; 0 for a full-length coach. */
const coachCut = (total: number) => (ROWS - rowsOf(total)) * ROW;

/** How long a coach for `total` travellers is, drawn `width` points across. */
export const coachLength = (total: number, width: number) => ((COACH_LENGTH - coachCut(total)) * width) / COACH_ACROSS;

/** Whether a group is drawn as bars: more than a coach holds, or people with no coach (`noCoach`). */
export const drawnAsBars = (total: number, noCoach = false) => noCoach || total > COACH_SEATS;

/**
 * Travellers per bar, the fewest that keep the biggest of `totals` to `most` bars. Give it every
 * group on the screen that is drawn as bars, so one bar is worth the same in all of them.
 */
export function barWorth(totals: readonly number[], most = 20) {
  const biggest = Math.max(1, ...totals);
  return PER_STEPS.find((per) => Math.ceil(biggest / per) <= most) ?? PER_STEPS[PER_STEPS.length - 1]!;
}

/** The words that go under bars worth more than one person; null when each bar is one person. */
export const barWords = (per: number) => (per > 1 ? `Each bar is ${per} people` : null);

/** What a screen reader hears, once. Never "all here": the roster may have come down only in part. */
export const coachWords = ({ here, total }: CoachCount) => (total > 0 ? `${Math.min(Math.max(here, 0), total)} of ${total} here` : 'Nobody travelling');

/** The see-through pictures that make a coach, each in `assets/images/coach`. */
export type CoachArt = 'end' | 'lit' | 'seats' | 'shell' | `last${1 | 2 | 3 | 4 | 5 | 6}`;

interface Box {
  height: number;
  left: number;
  top: number;
  width: number;
}

/** One picture: where it lies on the coach, and the part of it that shows. */
export interface CoachLayer {
  art: CoachArt;
  image: Box;
  key: string;
  window: Box;
}

/**
 * The pictures of a coach `width` across, back to front: the shell, the unlit rows above the last,
 * the last row with its own shade, the full lit rows and the lit part of a row. A coach for 30 or
 * fewer has its back end on top of the shell. Never more than that, whatever the count, and the
 * same pictures at every count, so a mark only moves a window's edge and nothing loads.
 *
 * Only the seats are cut at a row. The shell, which holds the floor and the shadow, is not: cut
 * there, a straight line showed across the aisle. `snap` rounds to the phone's pixels, so two
 * windows that meet share one edge.
 */
export function coachLayers({ here, total }: CoachCount, width: number, snap: (points: number) => number): CoachLayer[] {
  const at = (units: number) => snap((units * width) / COACH_ACROSS);
  const box = (left: number, top: number, right: number, bottom: number): Box => ({
    height: Math.max(0, at(bottom) - at(top)),
    left: at(left),
    top: at(top),
    width: Math.max(0, at(right) - at(left)),
  });
  const whole = box(0, 0, COACH_ACROSS, COACH_LENGTH);
  const layer = (key: string, art: CoachArt, window: Box, image = whole): CoachLayer => ({ art, image, key, window });
  const seats = Math.min(Math.max(0, Math.floor(total)), COACH_SEATS);
  const cut = coachCut(seats);
  const layers = [layer('shell', 'shell', box(0, 0, COACH_ACROSS, cut > 0 ? END_CUT - cut : COACH_LENGTH))];
  if (cut > 0) {
    const end = box(0, END_TOP - cut, COACH_ACROSS, COACH_LENGTH - cut);
    layers.push(layer('end', 'end', end, end));
  }
  if (seats === 0) return layers;

  const row = (index: number) => FRONT + index * ROW;
  const last = Math.ceil(seats / 4) - 1;
  const inLast = seats - last * 4;
  // Two of the six stand against the back wall: the last row of a full-length coach.
  const back = last === rowsOf(seats) - 1;
  const lastArt = `last${back ? inLast + 4 : inLast}` as CoachArt;
  const lastTop = row(last) - LAST_HEAD;
  const lit = Math.min(Math.max(0, Math.floor(here)), seats);
  const fullRows = Math.floor(lit / 4);
  return [
    ...layers,
    layer('seats', 'seats', box(0, 0, COACH_ACROSS, last > 0 ? row(last) : 0)),
    // Behind another row it starts on that row's line; as the first row it fades in from its own top.
    layer('last', lastArt, box(0, last > 0 ? row(last) : lastTop, COACH_ACROSS, lastTop + LAST_LENGTH), box(0, lastTop, COACH_ACROSS, lastTop + LAST_LENGTH)),
    layer('lit-rows', 'lit', box(0, FRONT, COACH_ACROSS, row(fullRows))),
    layer('lit-row', 'lit', box(0, row(fullRows), SEAT_ENDS[lit % 4]!, row(fullRows + 1))),
  ];
}

/** The box a group's bars fill unless told otherwise: about the coach's own. */
export function barsBox(width: number, lying: boolean) {
  return lying ? { height: width * 0.78, width: width * 2.7 } : { height: width * 2.41, width: width * 0.76 };
}

export interface BarsLayout {
  /**
   * The travellers counted before each bar, its share of the box's length (the last may hold fewer
   * people), and how much of it is lit.
   */
  bars: { before: number; length: number; lit: number }[];
  gap: number;
  thickness: number;
}

/** Bars side by side along a lying box, or stacked in a standing one, `per` travellers each. */
export function layoutBars({ here, total }: CoachCount, per: number, side: number, lying: boolean): BarsLayout {
  const count = Math.ceil(Math.max(0, total) / per);
  if (count === 0) return { bars: [], gap: 0, thickness: 0 };
  const thickness = Math.min(lying ? 14 : 20, (side / count) * 0.62);
  const gap = count > 1 ? Math.min(lying ? 9 : 10, (side - thickness * count) / (count - 1)) : 0;
  const bars = Array.from({ length: count }, (_, index) => ({
    before: index * per,
    length: Math.min(per, total - index * per) / per,
    lit: tickFill({ marked: here, total }, per, index),
  }));
  return { bars, gap, thickness };
}
