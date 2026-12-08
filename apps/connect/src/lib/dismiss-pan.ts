/**
 * The arithmetic of swipe to dismiss (MOTION-AUDIT E9): where a dragged surface sits for a given
 * drag, and whether letting go dismisses it. Pure worklets, so the gesture runs them on the UI
 * thread and the tests run them in Node.
 */

/** Apple's rubber-band constant: how firmly a surface resists past its edge. */
export const RUBBER_BAND = 0.55;

/** A flick faster than this, in points per second, dismisses whatever the distance. */
export const DISMISS_FLICK = 800;

/** How far down, as a share of the surface's height, a slow drag must go to dismiss it. */
export const DISMISS_SHARE = 0.25;

/**
 * How far a surface moves for a drag of `overshoot` points past its edge: nearly 1:1 at first,
 * then less and less, never reaching `dimension`. Keeps the sign of `overshoot`.
 */
export function rubberBand(overshoot: number, dimension: number, firmness?: number): number {
  'worklet';
  // Defaults are read in the body: a worklet carries what its body names, not its default parameters.
  const constant = firmness ?? RUBBER_BAND;
  if (dimension <= 0) return 0;
  const past = Math.abs(overshoot);
  const moved = (past * dimension * constant) / (dimension + constant * past);
  return overshoot < 0 ? -moved : moved;
}

/** The drag that puts a rubber-banded surface at `moved`: so a surface caught mid-spring stays under the finger. */
export function rubberBandInverse(moved: number, dimension: number, firmness?: number): number {
  'worklet';
  const constant = firmness ?? RUBBER_BAND;
  if (dimension <= 0) return 0;
  // The band nears `dimension` only as the drag grows without end, so stop just short of it.
  const past = Math.min(Math.abs(moved), dimension * 0.999);
  const drag = (past * dimension) / (constant * (dimension - past));
  return moved < 0 ? -drag : drag;
}

/**
 * Where a surface that dismisses downward sits for a drag of `drag` points: 1:1 toward dismissal,
 * rubber-banded above where it rests.
 */
export function dragPosition(drag: number, dimension: number): number {
  'worklet';
  return drag >= 0 ? drag : rubberBand(drag, dimension);
}

/** The drag that puts the surface at `position` (the inverse of `dragPosition`). */
export function dragFromPosition(position: number, dimension: number): number {
  'worklet';
  return position >= 0 ? position : rubberBandInverse(position, dimension);
}

/**
 * Whether letting go at `position` (points below rest) with `velocity` (points per second,
 * positive downward) dismisses the surface: a flick down faster than `flick`, or a drag past
 * `distance`. A flick back up keeps it, however far it was pulled.
 */
export function shouldDismiss({
  distance,
  flick: fastest,
  position,
  velocity,
}: {
  distance: number;
  flick?: number;
  position: number;
  velocity: number;
}): boolean {
  'worklet';
  const flick = fastest ?? DISMISS_FLICK;
  if (velocity < -flick) return false;
  if (velocity > flick && position > 0) return true;
  return position >= distance;
}
