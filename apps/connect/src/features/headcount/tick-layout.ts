/**
 * The tick bar (board pick 20): one thin, fixed-width tick per traveller, split by bus. Ticks never
 * stretch to fill the card: they keep their width, and the bar starts at the left like a ruler.
 * A big group first takes thinner ticks, then wraps onto more lines that share the bar's height,
 * so 300 travellers are still 300 ticks.
 */

/** One bus: how many of its travellers are marked here, out of how many travelling. */
export interface TickGroup {
  marked: number;
  total: number;
}

/** A run of ticks in one state on one line; `lead` is the space before its first tick. */
export interface TickRun {
  count: number;
  lead: number;
  on: boolean;
}

export interface TickLayout {
  /** Space between two ticks of one bus. */
  gap: number;
  /** Height of each line of ticks. */
  lineHeight: number;
  lines: TickRun[][];
  tick: number;
}

/** Tick widths and gaps, widest first; the narrowest still reads outdoors. */
const SIZES = [
  { gap: 3, tick: 5 },
  { gap: 3, tick: 4 },
  { gap: 2, tick: 3 },
] as const;

/** Space between lines when a big group wraps. */
export const TICK_LINE_GAP = 4;
/** No line is drawn shorter than this, however many lines there are. */
const MIN_LINE_HEIGHT = 6;

/** The space between two buses: a clear break, wider than any gap inside a bus. */
export const busGap = (size: { gap: number; tick: number }) => size.tick * 2 + size.gap * 2;

function place(groups: readonly TickGroup[], width: number, size: { gap: number; tick: number }) {
  const lines: TickRun[][] = [];
  let line: TickRun[] = [];
  let x = 0;
  for (const group of groups) {
    const total = Math.max(0, group.total);
    if (total === 0) continue;
    // Marked first: each bus reads as its own small progress bar.
    const marked = Math.min(Math.max(0, group.marked), total);
    for (let index = 0; index < total; index += 1) {
      const on = index < marked;
      let lead = x === 0 ? 0 : index === 0 ? busGap(size) : size.gap;
      if (x > 0 && x + lead + size.tick > width) {
        lines.push(line);
        line = [];
        x = 0;
        lead = 0;
      }
      const last = line.at(-1);
      // A tick continues the run before it when it is the same state, in the same bus, on the same line.
      if (last && last.on === on && index > 0 && x > 0) {
        last.count += 1;
      } else {
        line.push({ count: 1, lead, on });
      }
      x += lead + size.tick;
    }
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

/**
 * Lays the ticks out in `width` points, `height` tall: the widest ticks that fit on one line, or,
 * when even the narrowest do not fit, the narrowest wrapped onto as many lines as they need.
 */
export function layoutTicks(groups: readonly TickGroup[], width: number, height: number): TickLayout {
  const narrowest = SIZES[SIZES.length - 1]!;
  if (width <= 0) return { gap: narrowest.gap, lineHeight: height, lines: [], tick: narrowest.tick };
  for (const size of SIZES) {
    const lines = place(groups, width, size);
    if (lines.length <= 1) return { ...size, lineHeight: height, lines };
  }
  const lines = place(groups, width, narrowest);
  const lineHeight = Math.max(MIN_LINE_HEIGHT, Math.floor((height - TICK_LINE_GAP * (lines.length - 1)) / lines.length));
  return { ...narrowest, lineHeight, lines };
}
