import { useWindowDimensions } from "react-native";

/** The phone width the layouts were drawn at; a narrower phone has less room for the same text. */
const DRAWN_WIDTH = 390;

/**
 * From here the text is too large for side-by-side layouts: rows stack, so each word keeps a line
 * wide enough for it instead of breaking mid-word. 1.6 is iOS's first accessibility size (AX1,
 * 1.65) and Android's 1.8 and 2.0 at the drawn width; on a narrower phone it comes sooner (Android
 * at 1.3 on a 316 dp screen), since the same words have less room.
 */
export const LARGE_TEXT_SCALE = 1.6;

/** Whether text at this font scale, on a window this wide, counts as large (see `LARGE_TEXT_SCALE`). */
export function isLargeText(fontScale: number, windowWidth: number) {
  return fontScale * (DRAWN_WIDTH / Math.min(windowWidth, DRAWN_WIDTH)) >= LARGE_TEXT_SCALE;
}

/** Whether the phone's text is large for its width: layouts stack rather than sit side by side. */
export function useLargeText() {
  const { fontScale, width } = useWindowDimensions();
  return isLargeText(fontScale, width);
}

/**
 * The size a role's text draws at for this font scale: Dynamic Type scales it, up to the role's
 * own cap (`maxFontSizeMultiplier`).
 */
export function textScale(fontScale: number, maxFontSizeMultiplier?: number) {
  return maxFontSizeMultiplier ? Math.min(fontScale, maxFontSizeMultiplier) : fontScale;
}
