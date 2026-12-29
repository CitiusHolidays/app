import { useMemo, useState } from "react";
import { type LayoutChangeEvent, type StyleProp, StyleSheet, type TextStyle, View } from "react-native";
import Animated, { type CSSAnimationKeyframes } from "react-native-reanimated";

import { CSS_EASE_OUT } from "./entrances";
import { Text, type TextProps, useAppTheme } from "./primitives";
import { useReducedMotion } from "./reduced-motion";
import { motion } from "./tokens";

/** One piece of a ticker (see `tickerPieces`) and the key that keeps it in place while its neighbours change. */
export interface TickerGlyph {
  char: string;
  key: string;
}

/** Which way a change rolls: up as the value grows, down as it falls. */
export type TickerDirection = "up" | "down";

/** How a ticker moves: `default` for occasional values, `frequent` for counts tapped all day. */
export type TickerPreset = "default" | "frequent";

/**
 * First what rolls by itself: a figure, a Latin letter, a space, or the punctuation written with
 * them, each with the accents and joiners that lean on it. Then a run of anything else.
 */
const PIECES = /[ -~\u00a0-\u00bf\u2010-\u205e\p{Script=Latin}][\p{M}\u200c\u200d]*|[^ -~\u00a0-\u00bf\u2010-\u205e\p{Script=Latin}]+/gu;
/** Scripts read from the right, whose words would stand in the wrong order side by side. */
const FROM_THE_RIGHT = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;

/**
 * A value as the pieces a ticker draws, each a text of its own. Figures and Latin letters come one
 * by one. In other scripts letters join, and a vowel sign torn from its letter draws on a dotted
 * circle ("दिन" as "द", "ि", "न"), so a run of them is one piece and changes whole; so is an emoji.
 * A line read from the right is one piece altogether. By rule, not `Intl.Segmenter`: the phones'
 * engine is not known to have it.
 */
export function tickerPieces(value: string): string[] {
  if (FROM_THE_RIGHT.test(value)) return [value];
  return value.match(PIECES) ?? [];
}

/**
 * A changing value as glyphs keyed from the right (board pick 36, a numericText-style morph):
 * "Day 3 of 8" → "Day 4 of 8" keeps every glyph but the 3, which rolls to a 4. Keyed from the
 * right, a count growing a digit on the left ("9" → "10") rolls only the digits that changed.
 */
export function tickerGlyphs(value: string): TickerGlyph[] {
  const chars = tickerPieces(value);
  return chars.map((char, index) => ({ char, key: `${chars.length - 1 - index}:${char}` }));
}

/** The keys that differ between two values: what rolls when `from` becomes `to`. */
export function tickerChanges(from: string, to: string) {
  const before = new Set(tickerGlyphs(from).map((glyph) => glyph.key));
  return tickerGlyphs(to)
    .filter((glyph) => !before.has(glyph.key))
    .map((glyph) => glyph.key);
}

function firstNumber(value: string) {
  const match = /\d+/.exec(value);
  return match ? Number(match[0]) : null;
}

/**
 * Which way `from` → `to` rolls, read from the first number in each: up when it grows or holds,
 * down when it falls ("Starts in 12 days" → "11 days" rolls down). A word replacing a number
 * ("13" → "All") rolls up, as the count reaching its top; a number replacing a word rolls down.
 */
export function tickerDirection(from: string, to: string): TickerDirection {
  const before = firstNumber(from);
  const after = firstNumber(to);
  if (after === null) return "up";
  if (before === null) return "down";
  return after >= before ? "up" : "down";
}

/** What one change does: the glyphs that arrive, and the glyph each place lets go of. */
export function tickerStep(from: string, to: string) {
  const next = tickerGlyphs(to);
  const before = tickerGlyphs(from);
  const kept = new Set(before.map((glyph) => glyph.key));
  const arriving = new Set(next.filter((glyph) => !kept.has(glyph.key)).map((glyph) => glyph.key));
  const nextKeys = new Set(next.map((glyph) => glyph.key));
  // A place still on screen whose glyph changed hands its old glyph to the exit; a place the new
  // value no longer has (it got shorter) just goes, as the width snaps.
  const leaving = new Map<number, string>();
  before.forEach((glyph, index) => {
    const place = before.length - 1 - index;
    if (!nextKeys.has(glyph.key) && place < next.length) leaving.set(place, glyph.char);
  });
  return { arriving, leaving, next };
}

/** One word of a ticker: its glyphs with their places (counted from the right), its trailing space included. */
export interface TickerWord {
  glyphs: { glyph: TickerGlyph; place: number }[];
  /** The place of its last glyph: a key that holds while the words to its left change. */
  place: number;
}

/**
 * The glyphs grouped into words, each word keeping the space after it, so a ticker too wide for its
 * line wraps between words ("Day 3 / of 6") and never inside one ("Da/y").
 */
export function tickerWords(glyphs: TickerGlyph[]): TickerWord[] {
  const words: TickerWord[] = [];
  let current: TickerWord["glyphs"] = [];
  glyphs.forEach((glyph, index) => {
    const place = glyphs.length - 1 - index;
    current.push({ glyph, place });
    if (glyph.char === " " || place === 0) {
      words.push({ glyphs: current, place });
      current = [];
    }
  });
  return words;
}

interface Roll {
  enter: CSSAnimationKeyframes;
  enterMs: number;
  exit: CSSAnimationKeyframes;
  exitMs: number;
}

function roll(direction: TickerDirection, travel: number, reduced: boolean, preset: TickerPreset): Roll {
  if (reduced) {
    // No travel: the digits cross-fade in place.
    return {
      enter: { from: { opacity: 0 }, to: { opacity: 1 } },
      enterMs: motion.ticker.reduced,
      exit: { from: { opacity: 1 }, to: { opacity: 0 } },
      exitMs: motion.ticker.reduced,
    };
  }
  const sign = direction === "up" ? 1 : -1;
  const timing = motion.ticker[preset];
  return {
    enter: { from: { opacity: 0, transform: [{ translateY: sign * travel }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
    enterMs: timing.enter,
    exit: { from: { opacity: 1, transform: [{ translateY: 0 }] }, to: { opacity: 0, transform: [{ translateY: -sign * travel }] } },
    exitMs: timing.exit,
  };
}

/**
 * A value that rolls in place when it changes ("Day 3 of 8" → "Day 4 of 8", a countdown, a
 * headcount): glyphs that stay hold still; a changed one leaves as its replacement arrives from the
 * other side, up when the value grows and down when it falls (`tickerDirection`). It shows as it is
 * on first draw, so only a real change moves. Figures are tabular, so nothing beside them shifts,
 * and a change of width snaps. Transform and opacity, as Reanimated CSS animations on the UI thread.
 *
 * - `preset="default"`: 180 ms in, 150 ms out, travelling 0.6 of the line height.
 * - `preset="frequent"` (counts tapped tens of times a day): 120 ms in, 100 ms out, 4 pt of travel.
 * - Reduced motion: no travel; the digits cross-fade over 120 ms.
 *
 * In a script whose letters join, a run of letters is one piece and changes whole; the figures beside
 * it still roll one by one (`tickerPieces`).
 *
 * A value too wide for its line (a large text size) wraps between words, never inside one. A bar of
 * fixed height has room for one line only: it caps the glyphs (`maxFontSizeMultiplier`) and keeps
 * the value whole on that line (`wrap={false}`), so text beside it gives way instead.
 *
 * Read as one piece of text by screen readers; with `accessible={false}` it stays silent and the
 * block around it, which already says the whole answer, does the reading.
 *
 * Each glyph is its own text, so letter-spacing and kerning never apply between two of them: a
 * single text of the same characters draws at a different width. Room held for a ticker is a ticker
 * too (`onLayout` reporting its size), never a plain text, hidden by a container at `opacity: 0`:
 * a clear `color` in `style` is not hidden on Android, which draws `transparent` text in black.
 */
export function Ticker({
  accessible = true,
  maxFontSizeMultiplier,
  onLayout,
  preset = "default",
  style,
  tone,
  value,
  variant = "label",
  wrap = true,
}: {
  accessible?: boolean;
  /** A cap on how far the glyphs grow with the phone's text (a fixed-height bar's line); else the role's own. */
  maxFontSizeMultiplier?: number;
  onLayout?: (event: LayoutChangeEvent) => void;
  preset?: TickerPreset;
  style?: StyleProp<TextStyle>;
  tone?: TextProps["tone"];
  value: string;
  variant?: TextProps["variant"];
  /** Off for a fixed-height bar: the value keeps to one line at its full width, never wrapping. */
  wrap?: boolean;
}) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  // The change is decided against the value shown before it (adjusted in render, not in an effect).
  const [shown, setShown] = useState({ change: 0, direction: "up" as TickerDirection, previous: value, value });
  if (shown.value !== value) {
    setShown({ change: shown.change + 1, direction: tickerDirection(shown.value, value), previous: shown.value, value });
  }
  const travel = preset === "frequent" ? motion.distance.micro : Math.round(theme.type[variant].lineHeight * 0.6);
  const motionFor = useMemo(() => roll(shown.direction, travel, reduced, preset), [preset, reduced, shown.direction, travel]);
  const { arriving, leaving, next } = useMemo(() => tickerStep(shown.previous, shown.value), [shown.previous, shown.value]);
  const glyph = (char: string) => (
    <Text importantForAccessibility="no" maxFontSizeMultiplier={maxFontSizeMultiplier ?? theme.type[variant].maxFontSizeMultiplier} style={style} tabular tone={tone} variant={variant}>
      {char === " " ? " " : char}
    </Text>
  );
  return (
    <View
      accessibilityLabel={accessible ? value : undefined}
      accessible={accessible}
      importantForAccessibility={accessible ? undefined : "no-hide-descendants"}
      onLayout={onLayout}
      style={wrap ? styles.row : styles.line}
    >
      {tickerWords(next).map((word) => (
        // A word's glyphs stay on one line; a value too wide for its line wraps between words, never
        // inside one. Each word clips its own rolling glyphs to its line.
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" key={`word:${word.place}`} style={styles.word}>
          {word.glyphs.map(({ glyph: current, place }) => {
            const old = leaving.get(place);
            return (
              <View key={`place:${place}`}>
                <Animated.View
                  key={current.key}
                  style={
                    arriving.has(current.key)
                      ? {
                          animationDuration: motionFor.enterMs,
                          animationFillMode: "both",
                          animationName: motionFor.enter,
                          animationTimingFunction: CSS_EASE_OUT,
                        }
                      : undefined
                  }
                >
                  {glyph(current.char)}
                </Animated.View>
                {old === undefined ? null : (
                  <Animated.View
                    key={`leaving:${shown.change}`}
                    pointerEvents="none"
                    style={[
                      styles.leaving,
                      {
                        animationDuration: motionFor.exitMs,
                        animationFillMode: "forwards",
                        animationName: motionFor.exit,
                        animationTimingFunction: CSS_EASE_OUT,
                      },
                    ]}
                  >
                    {glyph(old)}
                  </Animated.View>
                )}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  leaving: { left: 0, position: "absolute", top: 0 },
  line: { flexDirection: "row", flexShrink: 0, flexWrap: "nowrap" },
  row: { flexDirection: "row", flexShrink: 1, flexWrap: "wrap" },
  word: { flexDirection: "row", flexWrap: "nowrap", overflow: "hidden" },
});
