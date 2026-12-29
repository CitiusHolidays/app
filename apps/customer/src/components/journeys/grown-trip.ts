import type { NativeStackNavigationOptions } from 'expo-router';
import type { PlatformOSType } from 'react-native';

/** A trip opened any other way than through its window comes in, and leaves, as a plain fade. */
export const FADE_MS = 220;

/** A little longer than the wall takes to come in over Journeys (`WALL_IN_MS` in `flight.ts`). */
export const UNSEEN_FADE_MS = 100;

/**
 * The trip route's options.
 *
 * `flown`: opened through its Journeys window. The layer over the app is the whole animation
 * (`flight.ts`), so the page is pushed and closed under it with none of its own. On iOS it has a
 * short fade nobody sees, the page being kept out of sight for as long: UIKit takes Journeys off the
 * screen only once a push has ended, and Journeys is still seen through the wall coming in over it.
 *
 * Every other way in (a row, the "today" bar, a link, a notification, or reduced motion) is a plain
 * fade, on both phones.
 *
 * Android: a transparent modal, so Journeys stays attached and drawn under the trip: the way back
 * comes home to it at once (an opaque screen gets Journeys detached, and it waited over a second,
 * blank, to be drawn again). iOS: the plain stack (a transparent modal there would present the plan
 * and updates screens modally, without their headers).
 *
 * The edge swipe is off: the trip has its own drag-back. Android's back, predictive gesture
 * included, reaches the trip through React Native's back handler on commit, not as a native
 * preview, so there is only ever one animation.
 */
export function grownTripOptions(os: PlatformOSType, flown = false): NativeStackNavigationOptions {
  return {
    contentStyle: { backgroundColor: 'transparent' },
    gestureEnabled: false,
    headerShown: false,
    presentation: os === 'android' ? 'transparentModal' : 'card',
    ...(flown && os === 'android' ? { animation: 'none' } : { animation: 'fade', animationDuration: flown ? UNSEEN_FADE_MS : FADE_MS }),
  };
}

/**
 * How a trip that did not come through a window leaves once it is dragged past the line (`DragBack`).
 * - fade: the page fades out where it was let go (`motion.exit`, 150), over Journeys drawn under
 *   it, then the route goes: Android, whose transparent modal lets Journeys show.
 * - native: the route goes at once and its own fade carries the page out: iOS, which draws Journeys
 *   only once the pop starts, so fading the page first would leave a blank screen behind it.
 * A worklet: the drag asks as the finger lets go, on the UI thread.
 */
export function dragBackExit(os: PlatformOSType): 'fade' | 'native' {
  'worklet';
  return os === 'android' ? 'fade' : 'native';
}

let cold = false;

/** A trip opened cold from a link has nothing under it; the trip screen says so as it opens. */
export function setColdTrip(next: boolean) {
  cold = next;
}

/** Whether Journeys, coming in, takes the place of such a trip: it fades in then, as the trip itself did. */
export const leavingColdTrip = () => cold;
