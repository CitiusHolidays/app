/**
 * The day pager's route of stops, and which stop the page on screen belongs to (UI thread where
 * marked). The pager pages through every line of the plan; the route shows one stop per dated
 * day, so a page without a day belongs to the day before it.
 */

/** For each page, the index of its stop on the route: its own day's, else the last day before it (the first stop before any). */
export function stopForPage(steps: readonly { dayLabel: string | null }[]): number[] {
  let stop = -1;
  return steps.map((step) => {
    if (step.dayLabel) stop += 1;
    return Math.max(0, stop);
  });
}

/**
 * The x of each stop's centre on a route `width` wide, with `inset` on each side and stops `size`
 * across, laid out first to last with the room shared between them (`space-between`).
 */
export function stopCentres(count: number, width: number, inset: number, size: number): number[] {
  if (count <= 0) return [];
  const first = inset + size / 2;
  if (count === 1) return [first];
  const step = (width - inset * 2 - size) / (count - 1);
  return Array.from({ length: count }, (_, index) => first + step * index);
}

/** The page settled at `offset`, on a pager whose pages are `interval` apart. */
export function pageAt(offset: number, interval: number, count: number) {
  'worklet';
  if (count <= 0 || interval <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(offset / interval)));
}

/** Whether a pager has come to rest on a page, not between two (a drag let go without a fling). */
export function onPage(offset: number, interval: number) {
  'worklet';
  if (interval <= 0) return false;
  return Math.abs(offset - Math.round(offset / interval) * interval) < 1;
}
