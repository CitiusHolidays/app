import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, type IconNames } from "./icon";
import { FADE_IN } from "./entrances";
import { face, PressableScale, Text, useAppTheme, useOneLine } from "./primitives";
import { useLargeText } from "./text-size";
import { space } from "./tokens";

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
 * The screen's opening: the title, light and large, with an optional trailing element whose foot is
 * just above its baseline (a sync pill, a reference), then a quiet line under it (a date, the trip)
 * and an optional small one. Nothing sits above the title. Read as one heading. Stack screens with a
 * native header use it as their first child so the top inset is not added twice.
 */
export function PageTitle({ kicker, meta, title, trailing }: { kicker?: string; meta?: string; title: string; trailing?: ReactNode }) {
  // At a large text size the trailing piece goes under the words, so the title keeps the width. At any
  // size it goes there too when both do not fit on one row, and it is never wider than the page.
  const large = useLargeText();
  return (
    <View style={styles.titleBlock}>
      <View style={large ? styles.titleStack : styles.titleRow}>
        <View accessible accessibilityLabel={[title, kicker, meta].filter(Boolean).join(", ")} accessibilityRole="header" style={large ? styles.titleWordsStacked : styles.titleWords}>
          <Text variant="display">{title}</Text>
          {kicker ? (
            <Text tone="quiet" variant="secondary">
              {kicker}
            </Text>
          ) : null}
          {meta ? (
            <Text tone="quiet" variant="meta">
              {meta}
            </Text>
          ) : null}
        </View>
        {trailing ? (
          <View style={styles.titleTrailing}>
            {/* Yoga lines a row up by the first thing in it: this, so never by the piece's own first child. */}
            {/* Keyed by the layout: while Yoga measures, it reads where the foot stood last, so the tall pill of large text left the row taller. */}
            <View key={large ? "large" : "row"} style={styles.titleFoot} />
            <View style={styles.titlePiece}>{trailing}</View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** A section heading in the title face, with an optional trailing text action ("Full plan", "See all"). */
export function SectionTitle({ action, children }: { action?: { label: string; onPress: () => void }; children: string }) {
  const theme = useAppTheme();
  const oneLine = useOneLine("body");
  // The words are one line tall; the touch area reaches past them to a full target, moving nothing.
  const reach = Math.ceil((theme.minTarget - (oneLine ?? theme.type.secondary).lineHeight) / 2);
  return (
    <View style={styles.sectionTitle}>
      <Text accessibilityRole="header" style={styles.sectionText} variant="section">
        {children}
      </Text>
      {action ? (
        <PressableScale accessibilityRole="button" hitSlop={{ bottom: reach, left: 10, right: 10, top: reach }} onPress={action.onPress}>
          <Text style={[oneLine, face(theme, "semibold")]} tone="link" variant="secondary">
            {action.label}
          </Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

/**
 * The frame for screens that only say one thing (refusals, the error screen): the paper ground,
 * a mark, a title with an optional small line under it, one sentence, an optional muted detail and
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
    <View style={{ backgroundColor: theme.color.paper, flex: 1 }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: theme.frame + space.xs }} contentInsetAdjustmentBehavior="never">
        <Spacer height={insets.top + space.xxl} />
        <View style={styles.messageBody}>
          <View style={styles.messageWords}>
            <Animated.View
              entering={FADE_IN}
              style={[styles.messageMark, { backgroundColor: theme.color.fill }]}
            >
              <Icon ios={icon.ios} md={icon.md} size={24} />
            </Animated.View>
            <View accessible accessibilityRole="header" style={styles.messageHeading}>
              <Text style={styles.centred} variant="display">
                {title}
              </Text>
              {kicker ? (
                <Text tone="quiet" variant="meta">
                  {kicker}
                </Text>
              ) : null}
            </View>
            <Text style={styles.sentence}>{text}</Text>
            {detail ? (
              <Text style={styles.sentence} tone="quiet" variant="secondary">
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
    height: 56,
    justifyContent: "center",
    width: 56,
  },
  messageWords: { alignItems: "center", gap: space.lg },
  // At a large text size the action wraps under the title rather than running off the edge.
  sectionTitle: { alignItems: "baseline", columnGap: space.md, flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  sentence: { maxWidth: 340, textAlign: "center" },
  // A title-face text stretches on its own; here it keeps the row's baseline, with the action on it.
  sectionText: { alignSelf: "baseline", flexShrink: 1 },
  titleBlock: { gap: space.xs + 2 },
  // What stands on the title's first baseline: a line of no height, this far under the trailing piece's
  // foot, as the approved pictures have the pill.
  titleFoot: { alignSelf: "flex-end", height: 0, marginBottom: -2, width: 0 },
  titlePiece: { flexShrink: 1 },
  titleRow: { alignItems: "baseline", columnGap: space.md, flexDirection: "row", flexWrap: "wrap", rowGap: space.sm },
  titleStack: { alignItems: "flex-start", gap: space.sm },
  titleTrailing: { flexDirection: "row", maxWidth: "100%" },
  titleWords: { flexGrow: 1, flexShrink: 1, gap: 2, maxWidth: "100%" },
  titleWordsStacked: { alignSelf: "stretch", gap: 2 },
});
