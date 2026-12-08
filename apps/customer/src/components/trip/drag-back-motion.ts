import type { Rect } from '../journeys/flight';

/**
 * The drag-back's maths, apart from the gesture so it can be tested (all UI thread). The page
 * follows the finger 1:1 down the screen and shrinks around the point it was grabbed at, so the
 * pixel under the finger stays under it; above where it was grabbed it resists (rubber band).
 */

/** Past this, by distance or by where the fling was going, the trip goes back into its card. */
export const LET_GO = 140;
/** Pull this far down before the page takes the touch from the scroll (iOS). */
export const SLOP = 12;
/**
 * Android: the page's ScrollView takes a vertical drag once it passes the system touch slop (8 dp),
 * even at the top where there is nothing to scroll, and the drag-back never gets the touch. So the
 * page takes it first, under that slop. A finger's events come a few points apart, so a 12 pt slop
 * always lost; only a synthetic jump past both in one event ever won.
 */
export const ANDROID_SLOP = 6;

/** How far down the pull goes before the page takes the touch, on `os`. */
export function slopFor(os: string) {
  return os === 'android' ? ANDROID_SLOP : SLOP;
}
/**
 * Once past the line, the drag counts as short again only this far back above it, so a finger
 * resting on the line ticks once, not on every tremor.
 */
export const REARM_BY = 16;
/** How hard an upward pull past the start resists: Apple's rubber-band constant. */
export const RUBBER_BAND = 0.55;

/** Where a fling was heading if the finger had kept decelerating (Apple's decay). */
export function project(velocity: number) {
  'worklet';
  const rate = 0.998;
  return ((velocity / 1000) * rate) / (1 - rate);
}

/** How far an element moves when pulled `overshoot` past its edge: less and less the further it goes. */
export function rubberBand(overshoot: number, dimension: number) {
  'worklet';
  return (overshoot * dimension * RUBBER_BAND) / (dimension + RUBBER_BAND * Math.abs(overshoot));
}

/** Where the page sits for a finger `translation` from where it grabbed: 1:1 down, rubber band up. */
export function follow(translation: number, screen: number) {
  'worklet';
  return translation >= 0 ? translation : rubberBand(translation, screen);
}

/**
 * The finger travel that `follow` turns into `drag`: itself downward, and back through the rubber
 * band above the start. For a page caught on its way back, so the finger carries on from where the
 * page is. The band never reaches a whole screen, so a drag below `-screen` is clamped just above it.
 */
export function unfollow(drag: number, screen: number) {
  'worklet';
  if (drag >= 0) return drag;
  const band = Math.max(drag, -screen + 1);
  return (band * screen) / (RUBBER_BAND * (screen + band));
}

/** How small the page gets under the finger: a quarter of the way down, by the time it has dragged half the screen. */
export function scaleFor(drag: number, screen: number) {
  'worklet';
  return 1 - Math.min(Math.max(drag, 0) / screen, 0.5) * 0.5;
}

/**
 * The page's transform for a drag of `drag`, grabbed at `grabY` (window points) on a page
 * `screen` tall that scales around its centre. The translation makes up for the scale pulling
 * the grab point toward the centre, so the finger stays on the same pixel: for a point y₀ and a
 * centre c, c + (y₀ − c)s + t = y₀ + d gives t = d + (y₀ − c)(1 − s).
 */
export function pageTransform(drag: number, grabY: number, screen: number) {
  'worklet';
  const scale = scaleFor(drag, screen);
  return { scale, translateY: drag + (grabY - screen / 2) * (1 - scale) };
}

/** Where the hero (the page's top `heroHeight` points) is on screen for that transform. */
export function heroRectAt(drag: number, grabY: number, screen: { height: number; width: number }, heroHeight: number): Rect {
  'worklet';
  const { scale, translateY } = pageTransform(drag, grabY, screen.height);
  return {
    height: heroHeight * scale,
    width: screen.width * scale,
    x: (screen.width / 2) * (1 - scale),
    y: (screen.height / 2) * (1 - scale) + translateY,
  };
}

/**
 * Whether letting go now would send the trip home: the drag, carried on by the finger's speed,
 * ends past the line. `wasPast` is whether the page had crossed it (`crossLine`); once past, the
 * line sits `REARM_BY` higher, so a release anywhere it has not re-armed still goes home: a tick
 * always means letting go sends it home, unless the finger flings it back up.
 */
export function pastLine(wasPast: boolean, drag: number, velocityY: number) {
  'worklet';
  const line = wasPast ? LET_GO - REARM_BY : LET_GO;
  return drag + project(velocityY) > line;
}

/**
 * Whether the page has crossed the line, for the haptic that marks it (G3: one `selection` per
 * crossing, re-armed when it comes back). It goes by the page's own position only: it crosses past
 * the line, and crosses back once the page has come `REARM_BY` back above it. The finger's speed
 * stays out of it. A projection ticked as a brisk pull began, far from the line (13 pt at 400 pt/s),
 * and the page then sprang back when the finger eased to a stop short of it, after the tick had said
 * it would go. Speed also comes in noisy: a pause, or one slow sample in a flick, dropped the
 * projection for a frame, and re-arming on it ticked again (Android: 4 ticks for 2 crossings). A
 * flick that sends the trip home before the page reaches the line goes without a tick, as no
 * haptic plays on release.
 */
export function crossLine(crossed: boolean, drag: number) {
  'worklet';
  // `>` both ways, like `pastLine`: a release wherever it still counts as crossed goes home.
  return crossed ? drag > LET_GO - REARM_BY : drag > LET_GO;
}
