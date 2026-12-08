import { createContext, type ReactNode, useContext, useEffect } from "react";
import { type DimensionValue, StyleSheet, type TextStyle, useWindowDimensions, View, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

import { Text, useAppTheme } from "./primitives";
import { ListCard, useRowStyle } from "./rows";
import type { TypeScale } from "./tokens";

/**
 * Loading states drawn as the screen they stand in for, so nothing moves when the data lands.
 * Every line of text is an invisible line of the same type with a bar drawn across it: Dynamic
 * Type and the taller Indic line heights size the placeholder exactly as they size the real text.
 * Under a `SkeletonPulse` the bars breathe slowly (opacity only, one loop for the whole screen;
 * still under reduced motion), so a slow 3G answer reads as on its way rather than stuck. Bars on
 * the night layer take `placeholderOnDark`; on paper they are the neutral tick grey. No shimmer.
 */

type Role = keyof TypeScale;

const PulseContext = createContext<SharedValue<number> | null>(null);

/** One breath shared by every placeholder under it. */
export function SkeletonPulse({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (reduced) return;
    opacity.set(withRepeat(withTiming(0.55, { duration: 1000, easing: Easing.inOut(Easing.ease) }), -1, true));
    return () => cancelAnimation(opacity);
  }, [opacity, reduced]);
  return <PulseContext.Provider value={opacity}>{children}</PulseContext.Provider>;
}

/** A placeholder fill. Its size comes from `style`, or from an invisible line inside it. */
export function SkeletonBlock({ children, dark, style }: { children?: ReactNode; dark?: boolean; style?: ViewStyle }) {
  const theme = useAppTheme();
  const pulse = useContext(PulseContext);
  const breath = useAnimatedStyle(() => ({ opacity: (pulse ? pulse.get() : 1) * (dark ? 1 : 0.55) }));
  return (
    <Animated.View style={[{ backgroundColor: dark ? theme.color.placeholderOnDark : theme.color.tickOff }, styles.block, style, breath]}>
      {children}
    </Animated.View>
  );
}

/** Holds exactly one line of `variant` (with `style`), drawing nothing. */
function Ghost({ style, variant }: { style?: TextStyle; variant?: Role }) {
  return (
    <Text accessibilityElementsHidden importantForAccessibility="no" style={[style, styles.ghost]} variant={variant}>
      {" "}
    </Text>
  );
}

/** One line of text at its real height, with the bar across the middle of it. */
export function SkeletonLine({ dark, style, variant, width }: { dark?: boolean; style?: TextStyle; variant?: Role; width: DimensionValue }) {
  return (
    <View style={{ width }}>
      <Ghost style={style} variant={variant} />
      <SkeletonBlock dark={dark} style={styles.bar} />
    </View>
  );
}

/** A paragraph: full lines, then a shorter last one. */
export function SkeletonParagraph({ last = "70%", lines = 2, variant }: { last?: DimensionValue; lines?: number; variant?: Role }) {
  return (
    <View>
      {Array.from({ length: lines }, (_, line) => line).map((line) => (
        <SkeletonLine key={line} variant={variant} width={line === lines - 1 ? last : "95%"} />
      ))}
    </View>
  );
}

/** A pill holding one label line (a timing pill, a chip). */
export function SkeletonPill({ dark, paddingVertical = 6, width }: { dark?: boolean; paddingVertical?: number; width: number }) {
  return (
    <SkeletonBlock dark={dark} style={{ ...styles.pill, paddingVertical, width }}>
      <Ghost variant="label" />
    </SkeletonBlock>
  );
}

/** A full-width button: as tall as a `Button`, taller when its label grows with Dynamic Type. */
export function SkeletonButton() {
  const theme = useAppTheme();
  return (
    <SkeletonBlock style={{ ...styles.button, minHeight: Math.max(48, theme.minTarget) }}>
      <Ghost variant="bodyStrong" />
    </SkeletonBlock>
  );
}

/** A round placeholder: an avatar, a round button. */
export function SkeletonCircle({ dark, size }: { dark?: boolean; size: number }) {
  return <SkeletonBlock dark={dark} style={{ borderRadius: size / 2, height: size, width: size }} />;
}

/** A section heading line (`SectionTitle`). */
export function SkeletonSection({ width = "40%" }: { width?: DimensionValue }) {
  return <SkeletonLine variant="section" width={width} />;
}

/**
 * The height one line of `role` takes on screen: its line height, grown with the phone's text
 * size the way `Text` grows it, so a placeholder stays the size of the text it stands in for.
 */
function useLineHeight(role: Role) {
  const theme = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const type = theme.type[role];
  return Math.round(type.lineHeight * Math.min(fontScale, type.maxFontSizeMultiplier ?? fontScale));
}

/** One static bar the height of a line of `role`; no breath. */
export function PlaceholderBar({ role = "meta", width = "100%" }: { role?: Role; width?: DimensionValue }) {
  const theme = useAppTheme();
  const height = useLineHeight(role);
  return <View style={[styles.staticBar, { backgroundColor: theme.color.tickOff, height, width }]} />;
}

function PlaceholderRow({ last }: { last: boolean }) {
  const rowStyle = useRowStyle(last);
  return (
    <View style={rowStyle}>
      <View style={styles.rowText}>
        <PlaceholderBar role="rowTitle" width="55%" />
        <PlaceholderBar role="secondary" width="85%" />
      </View>
    </View>
  );
}

/**
 * Stands in for a ListCard of `Row`s while they load: the same card, row padding, row height and
 * rules, with a title line and a subtitle line in each row, so the list lands in place.
 */
export function PlaceholderRows({ rows = 3 }: { rows?: number }) {
  return (
    <View accessibilityLabel="Loading" accessible>
      <ListCard>
        {Array.from({ length: rows }, (_, row) => row).map((row) => (
          <PlaceholderRow key={row} last={row === rows - 1} />
        ))}
      </ListCard>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { bottom: "18%", left: 0, position: "absolute", right: 0, top: "18%" },
  block: { borderRadius: 6 },
  button: { borderRadius: 999, justifyContent: "center", paddingVertical: 8 },
  ghost: { color: "transparent" },
  pill: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 12 },
  rowText: { flex: 1, gap: 2 },
  staticBar: { borderRadius: 6, opacity: 0.6 },
});
