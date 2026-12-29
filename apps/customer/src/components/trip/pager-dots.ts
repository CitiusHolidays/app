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
 * The middle of the stop each page belongs to, by page. Pages that share a stop share its x, so the
 * ring waits there while those pages pass. Empty before the route is laid out.
 */
export function pageCentres(pageStops: readonly number[], centres: readonly number[]) {
  return pageStops.map((stop) => centres[stop]).filter((x) => x !== undefined);
}

/**
 * The ring's centre on the route. At rest it is the middle of the settled page's stop, whatever the
 * list last said of its offset: a list that opens on a late page can report itself short of it, and
 * its last report can be lost. While the pager moves it follows the offset, from stop to stop.
 */
export function ringCentre({ centres, interval, moving, offset, page }: { centres: readonly number[]; interval: number; moving: boolean; offset: number; page: number }) {
  'worklet';
  const last = centres.length - 1;
  if (last < 0) return null;
  const at = Math.min(last, Math.max(0, moving && interval > 0 ? offset / interval : page));
  const before = Math.floor(at);
  const from = centres[before]!;
  const to = centres[Math.min(last, before + 1)]!;
  return from + (to - from) * (at - before);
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

/**
 * The route's curve on the map: the height of the route at `x` across a route `width` wide and
 * `height` tall, a gentle wave about one swing across with `pad` kept clear above and below, so
 * the stops on it scatter up and down the panel as a walked route does on a map.
 */
export function routeY(x: number, width: number, height: number, pad: number) {
  if (width <= 0) return height / 2;
  const swing = Math.max(0, height / 2 - pad);
  return height / 2 + swing * Math.sin((x / width) * Math.PI * 1.8 + 0.5);
}

/**
 * The dots of the dotted path along the curve from `from` to `to` (x), `spacing` apart along the
 * curve itself, so a steep stretch is as finely dotted as a flat one. Starts on `from`.
 */
export function dottedPath(from: number, to: number, y: (x: number) => number, spacing: number) {
  const points: { x: number; y: number }[] = [];
  if (to <= from || spacing <= 0) return points;
  let last = { x: from, y: y(from) };
  points.push(last);
  let travelled = 0;
  for (let x = from + 1; x <= to; x += 1) {
    const next = { x, y: y(x) };
    travelled += Math.hypot(next.x - last.x, next.y - last.y);
    last = next;
    if (travelled >= spacing) {
      points.push(next);
      travelled = 0;
    }
  }
  return points;
}

/** The ring of colour around each numbered pin, inside its size. */
export const PIN_BORDER = 2;

/** The number's size in a pin `size` across: 13 pt, or 10 in a small pin (under 21 pt), where two digits at 13 would break onto two lines. */
export function pinNumberSize(size: number) {
  return size < 21 ? 10 : 13;
}

/** How big each numbered pin is: 26 pt with room, shrinking for a long route to 18 pt, the least that holds two digits at 10 pt. */
export function pinSize(count: number, room: number) {
  return Math.max(18, Math.min(26, Math.floor(room / Math.max(1, count) / 1.2)));
}
