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
 * ends past the line. `wasPast` is whether the drag had crossed it (`crossLine`); once past, the
 * line sits `REARM_BY` higher, so a release just short of where it ticked still goes home.
 */
export function pastLine(wasPast: boolean, drag: number, velocityY: number) {
  'worklet';
  const line = wasPast ? LET_GO - REARM_BY : LET_GO;
  return drag + project(velocityY) > line;
}

/**
 * Where the drag stands against the line, for the haptic that marks crossing it: `past`, and the
 * furthest the drag has gone since it crossed, up to the line (`at`).
 */
export interface Crossing {
  at: number;
  past: boolean;
}

/** A drag that has not crossed the line. */
export const SHORT: Crossing = { at: 0, past: false };

/**
 * The crossing after a pan update (G3: one `selection` per crossing, re-armed when it crosses
 * back). It crosses when letting go would send the trip home (`pastLine`), and crosses back only
 * once the page itself has come `REARM_BY` back up from the furthest it went since crossing (capped
 * at the line), or all the way back to the start, with the release short again. Measuring from the
 * furthest point, not the crossing, keeps a flick that crossed early on its speed (at 14 pt, say)
 * from never re-arming. The finger's speed, which carries a flick past the line, comes in
 * noisy: a pause, or one slow sample in a flick, drops the projection for a frame, and re-arming on
 * the projection alone ticked again as it came back (Android: 4 ticks for 2 crossings, 2 for one
 * flick). The page's own position does not jump about like that.
 */
export function crossLine(was: Crossing, drag: number, velocityY: number): Crossing {
  'worklet';
  if (!was.past) return pastLine(false, drag, velocityY) ? { at: Math.min(drag, LET_GO), past: true } : was;
  const furthest = Math.max(was.at, Math.min(drag, LET_GO));
  const back = (drag <= 0 || drag < furthest - REARM_BY) && !pastLine(true, drag, velocityY);
  if (back) return SHORT;
  return furthest === was.at ? was : { at: furthest, past: true };
}
