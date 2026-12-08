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

/**
 * The stretch of the trip page's scroll over which the status bar's veil comes in, so nothing of
 * the hero (the back button, then the title, dates and chips) ever sits under the clock: from rest,
 * fully in by the time the hero's first piece, `gap` below the status bar at rest, reaches the
 * bar's bottom edge. Every later piece reaches that edge later, so all of them meet a solid veil.
 * A pulled or bounced page (a negative scroll) keeps it out, so the hero at rest is unchanged.
 */
export function statusVeilRange(gap: number): [number, number] {
  return [0, Math.max(1, gap)];
}

/** Room under the trip sheet's content so its last block clears either action layer. */
export const ACTIONS_CLEARANCE = 120;
