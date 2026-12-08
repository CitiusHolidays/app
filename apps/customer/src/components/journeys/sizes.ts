/**
 * Journeys' sizes from the screen, shared by the cards and their placeholders so a loading
 * screen is the size of the one it becomes. `column` is the width inside the side margins.
 * - cover: the lead trip as the full-bleed cover.
 * - peek: a card on a rail, narrow enough that the next one shows at the edge (board pick 10).
 * - rail: the height of the rails' cards.
 */
export function cardSizes(column: number, screenHeight: number) {
  return {
    cover: Math.round(Math.min(Math.max(screenHeight * 0.74, 520), 720)),
    peek: Math.round(column * 0.86),
    rail: 320,
  };
}

/** The height of the invite's trip pass photo window, and of its loading placeholder. */
export const TRIP_PASS_WINDOW = 240;
