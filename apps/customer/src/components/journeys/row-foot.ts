import type { SharedValue } from 'react-native-reanimated';

/** Where the row of trips tells it stands, for what lies under it. */
export interface RowFoot {
  /** How far it has moved, in windows. */
  at: SharedValue<number>;
  /** How tall each trip's words are, in the row's order; 0 for one not laid out yet. The first come before the row is first drawn. */
  onHeights: (heights: readonly number[]) => void;
}

/** Whether two reports of the heights are the same to a pixel, so nothing is drawn again for them. */
export function sameHeights(a: readonly number[], b: readonly number[]) {
  return a.length === b.length && a.every((height, index) => height > 0 === b[index]! > 0 && Math.abs(height - b[index]!) < 0.2);
}

/**
 * How far above the row's foot the words of the trip at the front end. The row is as tall as its
 * tallest trip, so one with a name on two lines leaves room under all the others. Between two trips
 * it goes from the one's to the other's. A trip far along the row may not be laid out yet: it adds
 * nothing to the row, and counts as its tallest until it is.
 */
export function roomUnderWords(heights: readonly number[], at: number) {
  'worklet';
  if (heights.length === 0) return 0;
  const row = Math.max(...heights);
  const last = heights.length - 1;
  const where = Math.min(Math.max(at, 0), last);
  const from = Math.floor(where);
  const here = heights[from]! || row;
  const next = heights[Math.min(from + 1, last)]! || row;
  return row - (here + (next - here) * (where - from));
}
