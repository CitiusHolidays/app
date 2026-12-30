/**
 * Three of the website's sign-in artworks (`public/images/auth`), cropped to the portrait header
 * at 1290 px wide and bundled, so the screen is whole without a connection.
 */
export interface Artwork {
  source: number;
}
export const HALLSTATT: Artwork = { source: require('../../../assets/images/sign-in/hallstatt.webp') };
export const SIGN_IN_ARTWORK: readonly Artwork[] = [
  HALLSTATT,
  { source: require('../../../assets/images/sign-in/udaipur.webp') },
  { source: require('../../../assets/images/sign-in/munnar.webp') },
];

/** How far the sign-in sheet rises over the photograph. */
export const SHEET_OVERLAP = 28;
