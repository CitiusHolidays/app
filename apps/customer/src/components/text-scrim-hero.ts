/** How far above the header's words their shade starts, and how far down it has turned to the foot, in points. */
export const RISE = 92;
export const TURN = 147;

/**
 * How strong the shade is, from its top down. The words' own shade over a photo reaches `.84`
 * where the place's name starts, 38 points down, which holds the lightest water (`waterColours`)
 * at 4.5:1 under the words on a white picture. Over the drawn sky, dark there already, it is
 * lighter and the cloud shows through. `clock` is the shade at the top, for the status bar.
 */
export const HERO_SHADE = {
  clock: { alpha: [0.86, 0.82, 0.46, 0.15, 0], fade: [44, 94, 138] },
  photo: { rise: { alpha: [0, 0.13, 0.42, 0.68], at: [0, 0.37, 0.76, 1] }, turn: { alpha: [0.68, 0.84, 0.92, 0.97], at: [0, 34 / TURN, 79 / TURN, 1] } },
  sky: { rise: { alpha: [0, 0.2, 0.3], at: [0, 0.79, 1] }, turn: { alpha: [0.3, 0.5, 0.78], at: [0, 51 / TURN, 1] } },
} as const;

/** A `#rrggbb` colour at this strength (0 to 1), so a fade keeps its hue. */
export function tint(colour: string, strength: number) {
  return `${colour}${Math.round(strength * 255).toString(16).padStart(2, '0')}`;
}
