import { Platform } from 'react-native';

import { isLargeText } from '@/lib/large-text';

import { coachLength } from './coach-picture-layout';

/** The sums behind headcount's screen, in points. */

/** Under the status bar. Android's own inset ends at the clock, the iPhone's already leaves room. */
export const TOP_GAP = Platform.OS === 'ios' ? 0 : 8;

/** The navy panel beside the names, and the coach in it. */
export const PANEL_WIDTH = 142;
const COACH_WIDTH = 134;
/** Over the coach, and between it and the count under it. */
export const PANEL_TOP = 20;
const PANEL_GAP = 12;
/** Bars that stand in for seats fill this much of the panel. */
const BARS = { height: 350, width: 102 };

/** The narrowest and the shortest phone with room for the coach beside the names. */
const BESIDE_WIDTH = 390;
const BESIDE_HEIGHT = 660;

/**
 * Whether the coach stands beside the names. On a narrow or short phone, and at large text, it lies
 * in a strip above them instead.
 */
export function coachBeside({ fontScale, height, width }: { fontScale: number; height: number; width: number }) {
  return width >= BESIDE_WIDTH && height >= BESIDE_HEIGHT && !isLargeText(fontScale);
}

/** What the panel has left for its picture, over the words at its foot. Unmeasured, the whole room. */
const roomOver = (panel: number, words: number) => (panel > 0 ? Math.max(0, panel - PANEL_TOP - PANEL_GAP - words) : Number.POSITIVE_INFINITY);

/** How wide to draw a standing coach, so that it ends over the count. */
export function coachWidth(total: number, panel: number, words: number) {
  return Math.floor(Math.min(COACH_WIDTH, roomOver(panel, words) / coachLength(total, 1)));
}

/** The box for standing bars. */
export function barsRoom(panel: number, words: number) {
  return { height: Math.min(BARS.height, roomOver(panel, words)), width: BARS.width };
}

export const ROW_LEAST = 60;
const ROW_MOST = 104;
/** From here a row is roomy: its seat is drawn larger. */
const ROOMY = 84;
/** The link under the names. */
export const LINK_HEIGHT = 48;
const UNDER_ROWS = 60;

/** How tall each name's row is: a few people share the whole height, many keep a thumb's room each. */
export function rowHeight(viewport: number, rows: number) {
  return Math.max(ROW_LEAST, Math.min(ROW_MOST, Math.floor((viewport - UNDER_ROWS) / Math.max(1, rows))));
}

export const isRoomy = (height: number) => height >= ROOMY;

/** The stop's name steps down when it does not fit: 28, 22, then 18 points, where it may end in dots. */
const TITLE_STEPS = [1, 22 / 28, 18 / 28] as const;

/** The step that fits a title `natural` points wide in `room`. Unmeasured, the full size. */
export function titleStep(natural: number, room: number) {
  if (natural <= 0 || room <= 0) return 1;
  return TITLE_STEPS.find((step) => natural * step <= room) ?? TITLE_STEPS[TITLE_STEPS.length - 1]!;
}

/** Choices to a row of the picker; the rest go in rows under it. */
export const PER_ROW = 4;

/** The picker as rows of equal parts, or null when a name would not fit its part: then it slides sideways. */
export function pickerGrid(choices: number, track: number, widest: number) {
  const across = Math.min(PER_ROW, Math.max(1, choices));
  const part = track > 0 ? track / across : 0;
  if (part > 0 && widest > part) return null;
  return { across, down: Math.ceil(choices / PER_ROW), part };
}
