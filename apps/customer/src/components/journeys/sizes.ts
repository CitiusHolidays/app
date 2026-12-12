/**
 * Journeys' sizes from the screen, shared by the cards and their placeholders so a loading
 * screen is the size of the one it becomes. `column` is the width inside the side margins.
 * - peek: a card on a rail, narrow enough that the next one shows at the edge (Direction A: 330
 *   of a 362 pt column).
 * - rail: the height of the rails' cards (410 on a 874 pt phone, less on a short one), taller at a
 *   large text size so the card's words keep their room.
 */
export function cardSizes(column: number, screenHeight: number, fontScale = 1) {
  const grow = Math.max(0, Math.min(fontScale, 2) - 1);
  return {
    peek: Math.round(column * 0.91),
    rail: Math.round(Math.min(Math.max(screenHeight * 0.47, 340), 410) + grow * 200),
  };
}

/** The height of the invite's trip pass photo window, and of its loading placeholder. */
export const TRIP_PASS_WINDOW = 240;
