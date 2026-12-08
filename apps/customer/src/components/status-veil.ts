/**
 * The status bar's backdrops ("veils") and icon colours, as pure functions of the scroll, so every
 * screen that scrolls under the clock brings its backdrop in the same way and tests can pin it.
 */

/** How far below the status bar a veil fades out; it also comes in over this much scroll. */
export const VEIL_FADE = 16;

/**
 * The stretch of a scroll over which a status-bar veil comes in: out at rest, fully in by the time
 * the screen's first piece, `gap` below the status bar at rest, reaches the bar's bottom edge, so
 * nothing ever sits under the clock without it. A long gap waits until the last `VEIL_FADE` points.
 * `rest` is where the scroll sits at rest (iOS rests an automatically inset scroll at minus the
 * status bar's height). A pulled or bounced scroll keeps the veil out, so the screen at rest is
 * unchanged; the range is never empty, which would divide by zero in the interpolation.
 */
export function statusVeilRange(gap: number, rest = 0): [number, number] {
  return [rest + Math.max(0, gap - VEIL_FADE), rest + Math.max(1, gap)];
}

/** Scroll positions and the veil's opacity at each, for `interpolate`. */
export interface VeilStops {
  input: number[];
  output: number[];
}

/** A veil that comes in over `range` and stays. */
export function veilIn([from, to]: [number, number]): VeilStops {
  return { input: [from, to], output: [0, 1] };
}

/**
 * The photo's own night band over a cover that paper later takes over (the Journeys cover): in as
 * the cover's first piece, `gap` below the status bar, reaches the bar, held over the photo, then
 * gone the moment the ground's veil is fully in at `handOver`, so the two never show together
 * through the soft edge.
 */
export function photoBand(gap: number, handOver: number): VeilStops {
  const [from, to] = statusVeilRange(gap);
  const out = Math.max(to + 1, handOver);
  return { input: [from, to, out, out + 1], output: [0, 1, 1, 0] };
}

/**
 * The status icons for the surface under them: light over a photo or its night band, and over
 * paper the scheme's own (dark on light paper, light in dark mode).
 */
export function statusBarStyleOver(surface: 'paper' | 'photo', scheme: 'dark' | 'light'): 'dark' | 'light' {
  return surface === 'photo' || scheme === 'dark' ? 'light' : 'dark';
}

/**
 * Where a tab screen's scroll rests and how far its first piece sits below the status bar. iOS
 * insets the scroll for the status bar itself (it rests at minus the bar's height, the content
 * `space.sm` below); Android pads for it, so the scroll rests at 0 with the content `space.md` down.
 */
export function tabScrollRest(os: string, topInset: number, spaceSm: number, spaceMd: number): { gap: number; rest: number } {
  return os === 'ios' ? { gap: spaceSm, rest: -topInset } : { gap: spaceMd, rest: 0 };
}
