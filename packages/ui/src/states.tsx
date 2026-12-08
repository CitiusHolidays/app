import { ActivityIndicator, StyleSheet, View } from "react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";

import { EASE_OUT } from "./entrances";
import { Icon } from "./icon";
import { Banner, Text, useAppTheme } from "./primitives";
import { useShowAfter } from "./show-after";
import { motion, space } from "./tokens";

/** The spinner fades in rather than popping; opacity, so reduced motion keeps it. */
const SPINNER_IN = FadeIn.duration(motion.quick).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

/**
 * A spinner for a wait the app cannot draw yet (a cold start resolving the session): nothing for
 * the first 300 ms (`motion.showAfter`), so a fast start goes from the splash straight to the
 * screen, then a 150 ms fade in, so a slow one never flashes it. `color` is passed in because the
 * root waits can sit above the theme provider.
 */
export function DelayedSpinner({ color, waiting = true }: { color: string; waiting?: boolean }) {
  const shown = useShowAfter(waiting);
  if (!shown) return null;
  return (
    <Animated.View entering={SPINNER_IN}>
      <ActivityIndicator color={color} testID="delayed-spinner" />
    </Animated.View>
  );
}

/** What went wrong with a form, read out as it appears. */
export function ProblemBanner({ text }: { text: string }) {
  return (
    <Banner tone="danger">
      <Text accessibilityLiveRegion="polite" variant="secondary">
        {text}
      </Text>
    </Banner>
  );
}

/** One quiet sentence with one mark: an empty state, or an all-clear (`good`), inside its block. */
export function QuietState({ good, text }: { good?: boolean; text: string }) {
  const theme = useAppTheme();
  return (
    <View accessible accessibilityLabel={text} style={styles.quiet}>
      <View style={[styles.mark, { backgroundColor: good ? theme.color.successSoft : theme.color.inset }]}>
        <Icon color={good ? theme.color.success : theme.color.muted} ios={good ? "checkmark" : "minus"} md={good ? "check" : "remove"} size={15} />
      </View>
      <Text style={styles.sentence} tone="muted" variant="secondary">
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { alignItems: "center", borderRadius: 18, height: 36, justifyContent: "center", width: 36 },
  quiet: { alignItems: "center", gap: space.md, paddingVertical: space.xl },
  sentence: { maxWidth: 280, textAlign: "center" },
});
