import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, type IconNames } from "./icon";
import { FADE_IN } from "./entrances";
import { PressableScale, Text, useAppTheme } from "./primitives";
import { space } from "./tokens";
import { useReducedTransparency } from "./use-reduced-transparency";

/** Room under a tab screen's content for the floating tab bar. */
export const TAB_BAR_CLEARANCE = 96;

/**
 * Room above or below scrolling content. Safe-area insets go in spacers, not in the scroll view's
 * content padding, so the content container's style never changes as the insets settle.
 */
export function Spacer({ height }: { height: number }) {
  return <View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{ height }} />;
}

/**
 * The screen's opening: an optional mono kicker (a Job Card code, a date line) over a serif title
 * and an optional muted meta line. Read as one heading. Stack screens with a native header use it
 * as their first child so the top inset is not added twice.
 */
export function PageTitle({ kicker, meta, title }: { kicker?: string; meta?: string; title: string }) {
  return (
    <View accessible accessibilityLabel={[title, kicker, meta].filter(Boolean).join(", ")} accessibilityRole="header" style={styles.titleBlock}>
      {kicker ? (
        <Text numberOfLines={1} tone="muted" variant="mono">
          {kicker}
        </Text>
      ) : null}
      <Text variant="display">{title}</Text>
      {meta ? (
        <Text tone="muted" variant="secondary">
          {meta}
        </Text>
      ) : null}
    </View>
  );
}

/** A section heading with an optional trailing text action ("See all"). */
export function SectionTitle({ action, children }: { action?: { label: string; onPress: () => void }; children: string }) {
  return (
    <View style={styles.sectionTitle}>
      <Text accessibilityRole="header" variant="section">
        {children}
      </Text>
      {action ? (
        <PressableScale accessibilityRole="button" hitSlop={10} onPress={action.onPress}>
          <Text tone="accent" variant="label">
            {action.label}
          </Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

const TINT_BANDS = Array.from({ length: 18 }, (_, index) => index);

/**
 * A faint Citius-blue wash that fades into the ground from the top of the screen. Stacked bands
 * stand in for a gradient; at these opacities the steps do not show. Under Reduce Transparency
 * (A1) there is no wash: the screen is the plain, solid ground.
 */
export function TopTint() {
  const theme = useAppTheme();
  const solid = useReducedTransparency();
  if (solid) return null;
  return (
    <View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={styles.tint}>
      {TINT_BANDS.map((band) => (
        <View key={band} style={{ backgroundColor: theme.color.accent, flex: 1, opacity: 0.1 * (1 - band / TINT_BANDS.length) ** 1.6 }} />
      ))}
    </View>
  );
}

/**
 * The frame for screens that only say one thing (refusals, the error screen): the tinted ground,
 * a mark, an optional mono kicker over a serif title, one sentence, an optional muted detail and
 * the actions, centred on the screen. The mark fades in (150ms); the words and the way out are
 * there at once, so the next tap is never held back.
 */
export function MessageScreen({
  actions,
  detail,
  icon,
  kicker,
  text,
  title,
}: {
  actions: ReactNode;
  detail?: string;
  icon: IconNames;
  kicker?: string;
  text: string;
  title: string;
}) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: theme.color.ground, flex: 1 }}>
      <TopTint />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: theme.frame + space.xs }} contentInsetAdjustmentBehavior="never">
        <Spacer height={insets.top + space.xxl} />
        <View style={styles.messageBody}>
          <View style={styles.messageWords}>
            <Animated.View
              entering={FADE_IN}
              style={[styles.messageMark, { backgroundColor: theme.color.card, borderColor: theme.color.border }]}
            >
              <Icon ios={icon.ios} md={icon.md} size={24} />
            </Animated.View>
            <View accessible accessibilityRole="header" style={styles.messageHeading}>
              {kicker ? (
                <Text tone="muted" variant="mono">
                  {kicker}
                </Text>
              ) : null}
              <Text style={styles.centred} variant="display">
                {title}
              </Text>
            </View>
            <Text style={styles.sentence}>{text}</Text>
            {detail ? (
              <Text style={styles.sentence} tone="muted" variant="secondary">
                {detail}
              </Text>
            ) : null}
          </View>
          <View style={{ gap: space.sm }}>{actions}</View>
        </View>
        <Spacer height={insets.bottom + space.xxl} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  centred: { textAlign: "center" },
  messageBody: { flexGrow: 1, gap: space.xl, justifyContent: "center" },
  messageHeading: { alignItems: "center", gap: space.xs + 2 },
  messageMark: {
    alignItems: "center",
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    height: 56,
    justifyContent: "center",
    width: 56,
  },
  messageWords: { alignItems: "center", gap: space.lg },
  // At a large text size the action wraps under the title rather than running off the edge.
  sectionTitle: { alignItems: "baseline", columnGap: space.md, flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  sentence: { maxWidth: 340, textAlign: "center" },
  tint: { height: 360, left: 0, position: "absolute", right: 0, top: 0 },
  titleBlock: { gap: space.xs + 2 },
});
