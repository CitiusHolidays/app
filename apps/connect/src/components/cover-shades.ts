/**
 * The navy over a photo, from its top edge down. Each keeps large white type at 3:1 and small at
 * 4.5:1 on a pure white picture, wherever the band sets it (trip-band.test.tsx has the sums).
 * - `foot`: a name on one line. The picture leads, dark only where the words lie.
 * - `whole`: a name on more lines, or large text, whose words reach up the picture. An even shade,
 *   lighter at the foot than the other.
 */
export const SHADES = {
  foot: { colors: ['scrimTop', 'scrimClear', 'scrimTitle', 'scrimFoot'], locations: [0, 0.26, 0.55, 1] },
  whole: { colors: ['scrimTop', 'scrimTitle', 'scrimTitle'], locations: [0, 0.3, 1] },
} as const;
export type Shade = keyof typeof SHADES;
