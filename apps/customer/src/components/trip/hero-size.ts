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

/** Room under the trip sheet's content so its last block clears either action layer. */
export const ACTIONS_CLEARANCE = 120;
