/**
 * The trip hero's height, shared by the trip screen and the card that grows into it, so the
 * card lands exactly on the hero. Poster (board pick 09): the whole first screen, less a peek of
 * the sheet. Foot: the photo with its type on the darkened foot.
 */
export function heroHeight(variant: 'A' | 'B', screenHeight: number, topInset: number) {
  return variant === 'A' ? Math.round(screenHeight - PEEK) : topInset + 470;
}

/** How much of the sheet shows under the poster hero, so the page reads as scrollable. */
export const PEEK = 96;

/** Room under the trip sheet's content so its last block clears either action layer. */
export const ACTIONS_CLEARANCE = 120;
