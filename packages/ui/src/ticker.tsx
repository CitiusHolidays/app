import { useMemo } from "react";
import { type StyleProp, StyleSheet, type TextStyle, View } from "react-native";
import Animated, { Easing, FadeInUp, FadeOutUp, LayoutAnimationConfig, useReducedMotion } from "react-native-reanimated";

import { Text, type TextProps, useAppTheme } from "./primitives";
import { motion } from "./tokens";

/** One character of a ticker and the key that keeps it in place while its neighbours change. */
export interface TickerGlyph {
  char: string;
  key: string;
}

/**
 * A changing value as glyphs keyed from the right (board pick 36, a numericText-style morph):
 * "Day 3 of 8" → "Day 4 of 8" keeps every glyph but the 3, which rolls to a 4. Keyed from the
 * right, a count growing a digit on the left ("9" → "10") rolls only the digits that changed.
 */
export function tickerGlyphs(value: string): TickerGlyph[] {
  const chars = Array.from(value);
  return chars.map((char, index) => ({ char, key: `${chars.length - 1 - index}:${char}` }));
}

/** The keys that differ between two values: what rolls when `from` becomes `to`. */
export function tickerChanges(from: string, to: string) {
  const before = new Set(tickerGlyphs(from).map((glyph) => glyph.key));
  return tickerGlyphs(to)
    .filter((glyph) => !before.has(glyph.key))
    .map((glyph) => glyph.key);
}

const EASE_OUT = Easing.bezier(...motion.easeOut);

/**
 * A value that rolls in place when it changes ("Day 3 of 8" → "Day 4 of 8", a countdown, a count):
 * glyphs that stay hold still; a changed one leaves upward as its replacement rises in (180 ms,
 * strong ease-out, transform and opacity on the UI thread). It shows as it is on first draw, so
 * only a real change moves. Figures are tabular, so nothing beside them shifts. Reduced motion:
 * the new value simply replaces the old. Read as one piece of text by screen readers.
 */
export function Ticker({ style, tone, value, variant = "label" }: { style?: StyleProp<TextStyle>; tone?: TextProps["tone"]; value: string; variant?: TextProps["variant"] }) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const rise = Math.round(theme.type[variant].lineHeight * 0.6);
  const [entering, exiting] = useMemo(
    () => [
      FadeInUp.duration(180).easing(EASE_OUT).withInitialValues({ opacity: 0, transform: [{ translateY: rise }] }),
      FadeOutUp.duration(150).easing(EASE_OUT).withInitialValues({ transform: [{ translateY: 0 }] }),
    ],
    [rise],
  );
  const glyphs = tickerGlyphs(value);
  return (
    <View accessible accessibilityLabel={value} style={styles.row}>
      <LayoutAnimationConfig skipEntering>
        {glyphs.map((glyph) => (
          <Animated.View entering={reduced ? undefined : entering} exiting={reduced ? undefined : exiting} key={glyph.key}>
            <Text importantForAccessibility="no" style={style} tabular tone={tone} variant={variant}>
              {glyph.char === " " ? " " : glyph.char}
            </Text>
          </Animated.View>
        ))}
      </LayoutAnimationConfig>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexShrink: 1, flexWrap: "nowrap", overflow: "hidden" },
});
