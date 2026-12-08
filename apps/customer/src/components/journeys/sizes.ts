/**
 * Journeys' card sizes from the screen, shared by the cards and their placeholders so a loading
 * screen is the size of the one it becomes. `column` is the width inside the side margins.
 * - lead: the trip under way or next, tall enough to be the first thing seen.
 * - card: every other trip in the stack.
 * - peek: a card on a rail, narrow enough that the next one shows at the edge (board pick 10).
 * - rail: the height of the other rails' cards.
 * - cover: the lead trip as the full-bleed cover.
 */
export function cardSizes(column: number, screenHeight: number) {
  return {
    card: 300,
    cover: Math.round(Math.min(Math.max(screenHeight * 0.74, 520), 720)),
    lead: Math.round(Math.min(Math.max(screenHeight * 0.54, 400), 500)),
    peek: Math.round(column * 0.86),
    rail: 320,
  };
}
