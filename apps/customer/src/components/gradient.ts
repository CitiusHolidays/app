import type { ViewStyle } from 'react-native';

/**
 * A top-to-bottom gradient as a view's own background (`backgroundImage`), so React Native hands
 * it to the platform's gradient layer (CAGradientLayer on iOS). expo-linear-gradient paints its
 * gradients into a bitmap on the main thread instead, and paints each one twice: two hero-sized
 * scrims took about 90 ms of the main thread as a trip opened, which held back the push and its
 * fade.
 *
 * `locations` (0–1) place the colours, evenly spread when left out. The colours keep one hue and
 * vary only in alpha, so the fade looks the same however the platform interpolates alpha.
 */
export function verticalGradient(colors: readonly string[], locations?: readonly number[]): Pick<ViewStyle, 'backgroundImage'> {
  const last = Math.max(1, colors.length - 1);
  return {
    backgroundImage: [
      {
        colorStops: colors.map((color, index) => ({ color, positions: [`${round((locations?.[index] ?? index / last) * 100)}%`] })),
        direction: 'to bottom',
        type: 'linear-gradient',
      },
    ],
  };
}

/** The ground colour with no alpha, for the gradient's clear end (a plain `transparent` greys the fade on Android). */
export function clearOf(colour: string) {
  return /^#[0-9a-f]{6}$/i.test(colour) ? `${colour}00` : 'transparent';
}

function round(percent: number) {
  return Math.round(percent * 1000) / 1000;
}
