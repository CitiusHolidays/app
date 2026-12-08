import type { NativeStackNavigationOptions } from 'expo-router';
import type { PlatformOSType } from 'react-native';

/** Compose opens at 60% of the screen, room to pick the group and start writing; drag up for all of it. */
export const COMPOSE_DETENTS = [0.6, 1];

/** Once the keyboard is up, compose takes the whole screen, so the message and the keyboard both fit. */
export const COMPOSE_WRITING_DETENTS = [1];

/**
 * The passport viewer (SCREENS C6, MOTION-AUDIT G7).
 *
 * iOS: the platform's own sheet at its large detent, with a grabber: it rises over the trip and a
 * swipe down closes it, natively. The viewer draws its own title and Close button.
 *
 * Android: a transparent modal, so the screen it opened from stays drawn under it: the page is
 * pulled down to close over that screen (`useDismissPan`), and the system back (predictive back
 * included) closes it as before. No animation of its own: it takes the stack's, which is a fade
 * under reduced motion.
 */
export function passportOptions(os: PlatformOSType): NativeStackNavigationOptions {
  const shared = { headerShown: false, title: 'Passport' } as const;
  if (os === 'ios') return { ...shared, presentation: 'formSheet', sheetAllowedDetents: [1], sheetGrabberVisible: true };
  if (os === 'android') return { ...shared, contentStyle: { backgroundColor: 'transparent' }, presentation: 'transparentModal' };
  return { ...shared, presentation: 'fullScreenModal' };
}

/**
 * Writing an announcement (SCREENS C7).
 *
 * iOS: a sheet that opens at 60% with a grabber and its header; the keyboard takes it to full
 * height (`useFullSheetWhileTyping`). A swipe down with words in the field asks before discarding
 * them (the screen's `usePreventRemove`), the same as the back gesture.
 *
 * Android: a modal. Android's form sheet is a bottom sheet with no header, and how it makes room
 * for the keyboard is not proven on a device yet, so compose stays a full modal there.
 */
export function composeOptions(os: PlatformOSType): NativeStackNavigationOptions {
  const shared = { title: 'New announcement' } as const;
  if (os === 'ios') {
    return { ...shared, presentation: 'formSheet', sheetAllowedDetents: COMPOSE_DETENTS, sheetGrabberVisible: true };
  }
  return { ...shared, presentation: 'modal' };
}
