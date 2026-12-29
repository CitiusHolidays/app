/** How many lines a field has room for before anything is written, and how many it grows to; past those its words scroll inside it. */
const LINES = { least: 3, most: 8 } as const;
/** The space over the first line and under the last, the outline included. */
export const PAD = 12;

/**
 * A field's least and most height, in lines of the text as this phone draws it. `room` is what the
 * keyboard, or without one the foot, leaves while this field is typed in: it never grows past that, so every line of it can be
 * scrolled into sight inside it. An empty field has no most: its whole prompt shows.
 */
export function fieldHeight({ empty, fontScale, lineHeight, room }: { empty: boolean; fontScale: number; lineHeight: number; room: number | null }) {
  const lines = (count: number) => Math.ceil(count * lineHeight * fontScale) + PAD * 2;
  const most = Math.min(lines(LINES.most), room ?? Number.POSITIVE_INFINITY);
  return { least: Math.min(lines(LINES.least), most), most: empty ? undefined : most };
}
