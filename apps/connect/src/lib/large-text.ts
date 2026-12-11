import { useWindowDimensions } from 'react-native';

/**
 * The text size from which side-by-side layouts stack: iOS's largest standard size (xxxL, a font
 * scale of about 1.35) and Android's 1.3. Below it, rows keep their trailing value beside the
 * title; from it, the value goes under the title so words keep the whole width.
 */
export const LARGE_TEXT_SCALE = 1.3;

/** Whether the phone's text size is large enough that side-by-side layouts should stack. */
export function isLargeText(fontScale: number) {
  // Android reports its "Large" 1.3 as a float a hair under it (1.2999999523), so allow for that.
  return fontScale >= LARGE_TEXT_SCALE - 0.001;
}

/** The phone's text size, read live: it changes while the app runs (Dynamic Type, Android's font size). */
export function useLargeText() {
  return isLargeText(useWindowDimensions().fontScale);
}
