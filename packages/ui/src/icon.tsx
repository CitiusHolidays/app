import { type AndroidSymbol, type SFSymbol, SymbolView } from "expo-symbols";
import { useWindowDimensions } from "react-native";

import { useAppTheme } from "./primitives";

/**
 * One icon's names: an SF Symbol for iOS, a Material Symbol for Android and web. Checked against
 * expo-symbols' lists, so a misspelt name fails to compile.
 */
export interface IconNames {
  ios: SFSymbol;
  md: AndroidSymbol;
}

/** How far an icon beside text grows with the phone's text size (`scaleWithText`). */
export const ICON_TEXT_SCALE_MAX = 1.6;

/**
 * The icon's drawn size at this text size: its own size, or for an icon set beside text, that size
 * scaled with the text up to `ICON_TEXT_SCALE_MAX` (never smaller than its own size).
 */
export function iconSize(size: number, fontScale: number, scaleWithText: boolean) {
  if (!scaleWithText) return size;
  return Math.round(size * Math.min(Math.max(fontScale, 1), ICON_TEXT_SCALE_MAX));
}

/**
 * One icon in two systems: an SF Symbol on iOS, a Material Symbol on Android and web, always the
 * size of its box (the Android glyph ignores the phone's font size; see the expo-symbols patch).
 * `scaleWithText` sizes an icon that sits beside a line of text with that text, up to a cap;
 * without it the icon keeps its size, for glyphs that fill a fixed shape (a round button, a ring).
 * Strokes are regular weight by default, the thin outline of Direction A (1.5 pt at 20-22 pt).
 * Icons are pictures of what their label or row already says, so screen readers skip them: a
 * control's name belongs on the control.
 */
export function Icon({
  color,
  ios,
  md,
  scaleWithText = false,
  size = 20,
  weight = "regular",
}: IconNames & { color?: string; scaleWithText?: boolean; size?: number; weight?: "light" | "regular" | "medium" | "semibold" | "bold" }) {
  const theme = useAppTheme();
  const { fontScale } = useWindowDimensions();
  return (
    <SymbolView
      accessibilityElementsHidden
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      name={{ android: md, ios, web: md }}
      size={iconSize(size, fontScale, scaleWithText)}
      tintColor={color ?? theme.color.ink}
      weight={weight}
    />
  );
}
