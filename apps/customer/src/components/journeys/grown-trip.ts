import { motion } from '@citius/ui';
import type { NativeStackNavigationOptions } from 'expo-router';
import type { PlatformOSType } from 'react-native';

/** As long as the platform's own push, so opening a trip never feels slower than before. */
export const GROW_MS = 380;

/** iOS: the trip's native fade in, which starts as the trip is pushed (`pushAtMs`). */
export const IOS_FADE_MS = 220;

/** How quickly the trip's words, chips and back button come up as the photo lands (Android). */
export const REVEAL_MS = 120;

/**
 * Android: how long the trip waits, once the photo has landed, for its page to be laid out and its
 * hero photo drawn before it comes up anyway. Until then the sharp photo in flight holds the
 * screen; coming up sooner would draw the hero's BlurHash or preview over that sharp photo (a
 * lower-quality copy of a picture already on screen), or a blank frame on a slow phone.
 */
export const LANDING_WAIT_MS = 400;

/**
 * Android: how long the grow waits, at most, for the copy of the card's photo to be drawn before
 * it starts (it is mounted unseen on press-in, so it nearly always already is). Starting before
 * it is drawn would fly the photo's BlurHash out of a sharp card.
 */
export const COPY_WAIT_MS = 150;

/**
 * Where in the grow the photo counts as landed and the trip starts coming up. The sheet curve
 * spends its last 100 ms or so on the final 1%, which reads as a still photo, so waiting for
 * exactly 1 held the trip back that long; from here, about 275 ms in, the photo is within 1% of the
 * hero (a few points) and the trip's fade ends as the grow does.
 */
export const LANDED_AT = 0.99;

/**
 * Or, sooner, once no edge of the photo is more than this many points from the hero: a move that
 * small under a page fading in reads as landed. A short flight gets there well before 1% (the
 * Journeys cover's ~150 pt flight is within 4 pt about 50 ms before it is within 1%); a long one
 * still lands at `LANDED_AT`.
 */
export const LANDED_WITHIN_PT = 4;

/**
 * Whether the photo in flight is home at the hero (UI thread). `progress` is how far along its
 * path the photo is (the eased grow), `distance` how far its farthest edge travels in all.
 */
export function hasLanded(progress: number, distance?: number): boolean {
  'worklet';
  return progress >= LANDED_AT || (distance !== undefined && (1 - progress) * distance <= LANDED_WITHIN_PT);
}

/**
 * The trip route's options: it grows from its Journeys card.
 *
 * Android: a transparent modal, so Journeys stays attached and drawn under the trip: the
 * drag-back shrinks the page over Journeys and the card flies home at once (an opaque screen gets
 * Journeys detached, and letting go waited over a second, blank, for it to be drawn again). No
 * native animation: the grow is the animation. The route is pushed the moment the card is let go
 * and mounts, unseen, under the photo still in flight (see `revealsOnLanding`), so its native fade
 * would only add 150 ms or more after the photo lands, with the tab bar still drawn over it.
 *
 * iOS: the plain stack with a short fade (a transparent modal there would present the plan and
 * updates screens modally, without their headers); pushed just before the photo lands.
 *
 * Under reduced motion no photo flies (Journeys pushes the trip straight away), so on Android the
 * trip cross-fades in and out natively rather than cutting in with nothing to cover it. iOS
 * already fades.
 *
 * Android's back, predictive gesture included, reaches the trip through React Native's back
 * handler on commit, not as a native preview: the system draws no peek of Journeys under the
 * transparent modal, the route leaves at once and the photo flies home in its place (see
 * `closeEventFor`), so there is only ever one animation.
 */
export function grownTripOptions(os: PlatformOSType, reduced = false): NativeStackNavigationOptions {
  const shared = { contentStyle: { backgroundColor: 'transparent' }, gestureEnabled: false, headerShown: false } as const;
  if (os === 'android') return { ...shared, animation: reduced ? 'fade' : 'none', presentation: 'transparentModal' };
  return { ...shared, animation: 'fade', animationDuration: IOS_FADE_MS, presentation: 'card' };
}

/**
 * How a trip dragged past the line leaves (`DragBack`). No photo flies under reduced motion; the
 * trip fades out (G1: "on commit, the trip fades out over 150 (no fly home)").
 * - fly: its photo flies home into the card it grew from (the page goes in the same frame).
 * - fade: the page fades out where it was let go (`motion.exit`, 150), over Journeys drawn under
 *   it, then the route goes: Android whenever no photo flies. Its transparent modal leaves as a cut
 *   even under reduced motion, where the route has a fade of its own only coming in.
 * - native: the route goes at once and its own fade carries the page out: iOS whenever no photo
 *   flies. iOS draws Journeys only once the pop starts, so fading the page first would leave a
 *   blank screen behind it for the length of the fade.
 */
export function dragBackExit(os: PlatformOSType, reduced: boolean, flying: boolean): 'fly' | 'fade' | 'native' {
  if (flying && !reduced) return 'fly';
  return os === 'android' ? 'fade' : 'native';
}

/**
 * iOS: how near (points) the photo in flight must be to the hero once the trip is pushed and has
 * rendered. From there the photo's last move is too small to see, so the time UIKit then takes to
 * mount the page and start its fade (150 ms or more on the simulator, the main thread busy, no
 * frames drawn) passes over a still photo instead of stopping it mid-flight.
 */
export const IOS_PUSH_WITHIN_PT = 8;

/**
 * iOS: how long the trip takes, once pushed, to render, mount and have UIKit start its fade:
 * 95 ms measured from the push to the route's `transitionStart` (iPhone 17 simulator, release
 * build). It was taken to be 35 ms, so the trip was pushed about 60 ms after the photo was already
 * within `IOS_PUSH_WITHIN_PT`, and its fade started that much later.
 */
export const IOS_PUSH_LATENCY_MS = 90;

/** The farthest any edge of the photo travels between its card and the hero (points). */
export function flightDistance(card: { height: number; width: number; x: number; y: number }, hero: { height: number; width: number; x: number; y: number }) {
  'worklet';
  return Math.max(
    Math.abs(card.x - hero.x),
    Math.abs(card.y - hero.y),
    Math.abs(card.x + card.width - (hero.x + hero.width)),
    Math.abs(card.y + card.height - (hero.y + hero.height))
  );
}

/**
 * When, into the grow, the trip is pushed. Android: at once, so the trip renders and mounts while
 * the photo grows and is ready when it lands.
 *
 * iOS: as soon as the photo will be within `IOS_PUSH_WITHIN_PT` of the hero by the time the trip
 * has rendered (`IOS_PUSH_LATENCY_MS`). A fixed 220 ms held the Journeys cover, which is nearly the
 * hero's size, on its bare photo long after it had landed (C-S1); a rail card flies farther and is
 * pushed later, never later than the 220 ms it always was. Pushed earlier still, UIKit's mount
 * stops the photo mid-flight for a frame or ten, and the push can finish and take Journeys (and
 * the photo in flight) off screen before the photo has landed.
 */
export function pushAtMs(os: PlatformOSType, distance = Infinity): number {
  if (os === 'android') return 0;
  for (let ms = 0; ms < IOS_FADE_MS; ms += 4) {
    if ((1 - growCurve(Math.min(1, (ms + IOS_PUSH_LATENCY_MS) / GROW_MS))) * distance <= IOS_PUSH_WITHIN_PT) return ms;
  }
  return IOS_FADE_MS;
}

/**
 * The grow's curve (`motion.easeDrawer`, the iOS sheet curve the photo flies on), on the JS thread:
 * how far along the photo is at `t` of the grow's time.
 */
export function growCurve(t: number): number {
  const [x1, y1, x2, y2] = motion.easeDrawer;
  const at = (a: number, b: number, m: number) => 3 * (1 - m) ** 2 * m * a + 3 * (1 - m) * m * m * b + m ** 3;
  let lo = 0;
  let hi = 1;
  for (let step = 0; step < 30; step += 1) {
    const mid = (lo + hi) / 2;
    if (at(x1, x2, mid) < t) lo = mid;
    else hi = mid;
  }
  return at(y1, y2, (lo + hi) / 2);
}

/**
 * Whether the trip page stays unseen while the photo is in flight and comes up as it lands (UI
 * thread, `DragBack`). Only where Journeys stays drawn under the trip, which is Android's
 * transparent modal; on iOS the native fade shows it.
 */
export function revealsOnLanding(os: PlatformOSType): boolean {
  return os === 'android';
}

/**
 * When the trip, closed by its back button or the system back, hands the photo to Journeys to fly
 * home. Android: as the trip unmounts, which is as back is pressed and before Journeys is focused
 * again (focused, Journeys puts the card straight back); the trip goes at once, with no native
 * animation, so the photo flies home in its place. iOS: as the pop starts.
 */
export function closeEventFor(os: PlatformOSType): 'unmount' | 'transitionStart' {
  return os === 'android' ? 'unmount' : 'transitionStart';
}
