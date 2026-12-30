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

/**
 * The room after the last card, so the last page scrolls to its own offset like every other: a
 * list that ends at its last card's edge stops short of it, closer than one page to the page
 * before, and the ring would stop short of the last stop. At least the inset.
 */
export function trailingRoom(viewport: number, inset: number, card: number) {
  return Math.max(inset, viewport - inset - card);
}

/**
 * How far ahead a release's speed carries it, in ms of travel at that speed: UIKit's "fast"
 * deceleration (0.99 per ms) runs a flick out to about a tenth of a second of its speed.
 */
const CARRY_MS = 99;

/**
 * The page a pager let go at `offset`, moving at `velocity` (points per ms, + toward later pages),
 * should rest on: the drag carried on by its speed (`CARRY_MS`), to the nearest page, and never
 * more than one page from `from`, the page the drag began on. A slow nudge comes back; half a page,
 * or a flick that would carry it there, turns it.
 */
export function releasePage(from: number, offset: number, velocity: number, interval: number, count: number) {
  'worklet';
  if (count <= 0 || interval <= 0) return 0;
  const carried = Math.round((offset + velocity * CARRY_MS) / interval);
  return Math.min(count - 1, Math.max(0, from - 1, Math.min(from + 1, carried)));
}

/**
 * Where Android's own snap takes a release (React Native's `flingAndSnap` with
 * `disableIntervalMomentum`): any speed above the platform's fling minimum turns the page the way
 * it is moving, however slight the drag; with none it goes to the nearest page.
 */
export function androidSnapPage(offset: number, velocity: number, interval: number, count: number) {
  'worklet';
  if (count <= 0 || interval <= 0) return 0;
  const at = offset / interval;
  const page = velocity > 0 ? Math.ceil(at) : velocity < 0 ? Math.floor(at) : Math.round(at);
  return Math.min(count - 1, Math.max(0, page));
}

/**
 * The page to send a pager to when a drag ends, where the platform's own snap would get it wrong;
 * `null` where it gets it right. Android turns the page for any speed at all, so a slow nudge that
 * barely moved the card (or a finger easing to a stop) jumps to the next one: the pager goes where
 * `releasePage` says instead. iOS is left alone: React Native picks its page the same way, but
 * UIKit reports no speed for a finger that came to rest before it lifted, and it was never seen to
 * turn a page on a nudge there.
 * `fingerVelocity` is what the drag's end reports: on Android the finger's own speed (points per ms,
 * + to the right), the opposite of the content's.
 */
export function releaseCorrection(os: string, from: number, offset: number, fingerVelocity: number, interval: number, count: number) {
  'worklet';
  if (os !== 'android') return null;
  const velocity = -fingerVelocity;
  const want = releasePage(from, offset, velocity, interval, count);
  return want === androidSnapPage(offset, velocity, interval, count) ? null : want;
}

