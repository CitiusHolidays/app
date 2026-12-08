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

/** Whether the photo in flight is home at the hero (UI thread). */
export function hasLanded(progress: number): boolean {
  'worklet';
  return progress >= LANDED_AT;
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
 * When, into the grow, the trip is pushed. Android: at once, so the trip renders and mounts while
 * the photo grows and is ready when it lands. iOS: 220 ms in, as the native fade-in then ends as
 * the photo settles; earlier, the push would finish and take Journeys (and the photo in flight)
 * off screen before the photo had landed.
 */
export function pushAtMs(os: PlatformOSType): number {
  return os === 'android' ? 0 : IOS_FADE_MS;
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
