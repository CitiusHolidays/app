import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { type DimensionValue, type StyleProp, StyleSheet, type TextStyle, useWindowDimensions, View, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  FadeIn,
  FadeOut,
  ReduceMotion,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

import { EASE_IN_OUT, EASE_OUT } from "./entrances";
import { Text, useAppTheme } from "./primitives";
import { useReducedMotion } from "./reduced-motion";
import { ListCard, useRowStyle } from "./rows";
import { useShowAfter } from "./show-after";
import { motion } from "./tokens";
import type { TypeScale } from "./typefaces";

/**
 * Loading states drawn as the screen they stand in for, so nothing moves when the data lands.
 * Every line of text is an invisible line of the same type with a bar drawn across it: Dynamic
 * Type and the taller Indic line heights size the placeholder exactly as they size the real text.
 * Under a `SkeletonPulse` the bars breathe slowly (opacity 1 → 0.55 over `motion.pulse`, ease-in-out,
 * and back): one clock on the UI thread for the whole screen, so every bar breathes together however
 * late it mounts, and still under reduced motion. A slow 3G answer reads as on its way rather than
 * stuck. Outside a pulse a bar is still (a list's quiet placeholder). Bars are a see-through tint
 * (`placeholder`), so they show on paper, a card or a filled panel alike; on navy and over a photo's
 * ground, `dark` makes them brighter (`placeholderOnDark`). No shimmer.
 * Every bar holds its place but draws nothing for its first 300 ms (`motion.showAfter`): a load
 * that lands sooner goes straight to the content, never flashing a skeleton for a frame or two (R9).
 */

type Role = keyof TypeScale;

const PulseContext = createContext<SharedValue<number> | null>(null);

/** The lowest a breathing bar fades to, at the bottom of each breath. */
const PULSE_LOW = 0.55;

/** One breath shared by every placeholder under it. */
export function SkeletonPulse({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (reduced) return;
    opacity.set(withRepeat(withTiming(PULSE_LOW, { duration: motion.pulse, easing: EASE_IN_OUT }), -1, true));
    return () => cancelAnimation(opacity);
  }, [opacity, reduced]);
  return <PulseContext.Provider value={opacity}>{children}</PulseContext.Provider>;
}

/** A placeholder fill. Its size comes from `style`, or from an invisible line inside it. */
export function SkeletonBlock({ children, dark, style }: { children?: ReactNode; dark?: boolean; style?: ViewStyle }) {
  const theme = useAppTheme();
  const pulse = useContext(PulseContext);
  const shown = useShowAfter(true);
  const breath = useAnimatedStyle(() => ({ opacity: shown ? (pulse ? pulse.get() : 1) : 0 }));
  return (
    <Animated.View style={[{ backgroundColor: dark ? theme.color.placeholderOnDark : theme.color.placeholder, borderRadius: theme.radius.small }, style, breath]}>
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
  const shown = useShowAfter(true);
  return <View style={[{ backgroundColor: theme.color.placeholder, borderRadius: theme.radius.small, height, width }, shown ? null : styles.waiting]} />;
}

function PlaceholderRow({ last }: { last: boolean }) {
  const rowStyle = useRowStyle(last);
  return (
    <View style={rowStyle}>
      <View style={styles.rowText}>
        {/* The title's line in a `Row`: a name's words at the lead's line height (`WrappingTitle`). */}
        <PlaceholderBar role="body" width="55%" />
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

/**
 * How long the reveal's two fades run (F1, CH10): the content arriving and the skeleton leaving,
 * both from the first frame, overlapping. Reduced motion keeps them, as they are opacity only; the
 * arrival is quicker, a plain fade.
 */
export function revealTimings(reduced: boolean) {
  return { contentIn: reduced ? motion.quick : motion.fast, skeletonOut: motion.exit };
}

/** The reveal's two fades, built as the screen asks for them. They run whatever the system's motion setting (see `revealTimings`). */
function useRevealMotion(reduced: boolean) {
  return useMemo(() => {
    const { contentIn, skeletonOut } = revealTimings(reduced);
    return {
      contentIn: FadeIn.duration(contentIn).easing(EASE_OUT).reduceMotion(ReduceMotion.Never),
      skeletonOut: FadeOut.duration(skeletonOut).easing(EASE_OUT).reduceMotion(ReduceMotion.Never),
    };
  }, [reduced]);
}

/**
 * Whether the skeleton standing in while `loading` was ever drawn (it waits 300 ms,
 * `motion.showAfter`): true from then until the next wait starts. Content that replaces a skeleton
 * someone saw fades in; content that beat the skeleton is simply there. For a list whose rows
 * arrive in place of a skeleton (E11), the list's few first rows read it to fade in once.
 */
export function useSkeletonSeen(loading: boolean) {
  const late = useShowAfter(loading);
  // Adjusted in render, not in an effect: a new wait starts unseen.
  const [seen, setSeen] = useState(false);
  if (loading && late !== seen) setSeen(late);
  return seen;
}

/**
 * A skeleton turning into its content (F1, CH10): one crossfade on the container, never an
 * entrance per row. While `loading`, nothing for the first 300 ms (`motion.showAfter`, R9), then
 * the `skeleton`, chrome and all; once it ends, `children`. `skeleton` is for placeholders only,
 * never for an answer: an offline note or "not saved" is a resolved state, so the caller ends
 * `loading` and passes it as `children`, where it shows from the first frame. The skeleton fades
 * out over 150 ms as the content fades in over 250 ms, both from the same frame, so there is never
 * a blank frame between them. A load that ends before the
 * skeleton would show (300 ms, `motion.showAfter`) swaps straight to the content with no fade, and
 * content already there as the screen opens is simply there. Reduced motion: the same, as plain
 * fades (the content's quicker). Nothing waits on the fade: the content is laid out, and can be
 * tapped, from its first frame.
 *
 * `style` goes on both layers (`{ flex: 1 }` when the reveal is the whole screen).
 */
export function SkeletonReveal({
  children,
  loading,
  skeleton,
  style,
}: {
  children?: ReactNode;
  loading: boolean;
  skeleton: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const fades = useRevealMotion(reduced);
  const seen = useSkeletonSeen(loading);
  const content = children !== null && children !== undefined && children !== false;
  return (
    <>
      {loading ? (
        // Nothing shows for the first 300 ms (R9): the layer is there, laid out, but clear until then.
        <Animated.View exiting={seen ? fades.skeletonOut : undefined} key="skeleton" style={[style, seen ? null : styles.waiting]}>
          {skeleton}
        </Animated.View>
      ) : null}
      {!loading && content ? (
        <Animated.View entering={seen ? fades.contentIn : undefined} key="content" style={style}>
          {children}
        </Animated.View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  bar: { bottom: "18%", left: 0, position: "absolute", right: 0, top: "18%" },
  button: { borderRadius: 999, justifyContent: "center", paddingVertical: 8 },
  // Opacity, never a clear colour: Android draws `transparent` text in its default black.
  ghost: { opacity: 0 },
  pill: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 12 },
  rowText: { flex: 1, gap: 2 },
  waiting: { opacity: 0 },
});
