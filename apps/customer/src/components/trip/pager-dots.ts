/**
 * The map pager's route of stops, and which stop the page on screen belongs to (UI thread where
 * marked). The trip's day pager pages through every line of the plan and shows one stop per dated
 * day, so a page without a day belongs to the day before it; the day plan's pager pages through
 * one day's stops, a stop to a page.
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

/** How big each stop on the route is: a long route's stops shrink to fit, from 14 pt down to 6 pt. */
export function stopSize(count: number, room: number) {
  return Math.max(6, Math.min(14, Math.floor(room / Math.max(1, count) / 1.6)));
}

/**
 * The touch area of each stop on a route `width` wide with `inset` on each side: 44 pt where the
 * stops have room, else their share of the route, and never smaller than the stop itself.
 */
export function stopTarget(count: number, width: number, inset: number, size: number) {
  if (count <= 0) return size;
  return Math.max(size, Math.min(44, Math.floor((width - inset * 2) / count)));
}

/**
 * The room after the last card, so the last page scrolls to its own offset like every other: a
 * list that ends at its last card's edge stops short of it, closer than one page to the page
 * before, and the ring would stop short of the last stop. At least the inset.
 */
export function trailingRoom(viewport: number, inset: number, card: number) {
  return Math.max(inset, viewport - inset - card);
}

/**
 * Where the ring marking the page on screen sits for each scroll offset: page `i` rests at
 * `i * interval` (see `trailingRoom`), its ring at its stop's centre. Pages that share a stop
 * share its x, so the ring waits there while those pages pass.
 */
export function ringTrack(pageStops: readonly number[], centres: readonly number[], interval: number) {
  const offsets: number[] = [];
  const xs: number[] = [];
  pageStops.forEach((stop, page) => {
    const x = centres[stop];
    if (x === undefined) return;
    offsets.push(page * interval);
    xs.push(x);
  });
  return { offsets, xs };
}
