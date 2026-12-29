/** The header's height under the status bar. */
const BELOW_CLOCK = 354;
/** How far the sheet comes up over the photo. */
export const SHEET_LIP = 32;

export function placeHeroHeight(topInset: number) {
  return topInset + BELOW_CLOCK;
}
