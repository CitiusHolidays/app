import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";

import { Icon, type IconNames } from "./icon";
import { initials } from "./initials";
import { PressableScale, Surface, Text, useAppTheme } from "./primitives";
import { useLargeText } from "./text-size";
import { space } from "./tokens";

/** A ListCard's padding above its first row and below its last. */
const LIST_CARD_INSET = 2;

/** A card that holds a list of rows separated by inset rules. */
export function ListCard({ children }: { children: ReactNode }) {
  return <Surface style={styles.listCard}>{children}</Surface>;
}

/**
 * One row's slice of a `ListCard`, for a virtualized list where each row is its own item: the
 * first slice draws the card's top edge and corners, the last its bottom, and stacked together
 * they draw the same card as a `ListCard` of the same rows.
 */
export function ListCardCell({ children, first, last }: { children: ReactNode; first: boolean; last: boolean }) {
  const theme = useAppTheme();
  const radius = theme.radius.surface;
  return (
    <View
      style={{
        backgroundColor: theme.color.card,
        borderBottomLeftRadius: last ? radius : 0,
        borderBottomRightRadius: last ? radius : 0,
        borderBottomWidth: last ? StyleSheet.hairlineWidth : 0,
        borderColor: theme.color.border,
        borderLeftWidth: StyleSheet.hairlineWidth,
        borderRightWidth: StyleSheet.hairlineWidth,
        borderTopLeftRadius: first ? radius : 0,
        borderTopRightRadius: first ? radius : 0,
        borderTopWidth: first ? StyleSheet.hairlineWidth : 0,
        paddingBottom: last ? LIST_CARD_INSET : 0,
        paddingHorizontal: space.lg,
        paddingTop: first ? LIST_CARD_INSET : 0,
      }}
    >
      {children}
    </View>
  );
}

/** The look of one row: the row's own padding and its rule, sized by the theme's row height. */
export function useRowStyle(last?: boolean) {
  const theme = useAppTheme();
  return [
    styles.row,
    { borderBottomColor: theme.color.rule, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, minHeight: theme.density.row },
  ];
}

/**
 * A row with an optional leading slot, a title, a subtitle and an optional trailing element.
 * With `onPress` the whole row is one button. Without it, the text is one accessibility element
 * and the trailing element (a Call button, say) stays separately reachable: an `accessible`
 * wrapper would hide it from VoiceOver.
 */
export function Row({
  accessibilityLabel,
  chevron,
  detail,
  last,
  leading,
  onPress,
  subtitle,
  subtitleLines = 2,
  title,
  trailing,
}: {
  accessibilityLabel?: string;
  chevron?: boolean;
  /** Shown under the subtitle, inside the text column (a status pill, say). */
  detail?: ReactNode;
  /** The last row in a card draws no rule under it. */
  last?: boolean;
  leading?: ReactNode;
  onPress?: () => void;
  subtitle?: string;
  /** Lines before the subtitle truncates; 0 shows it all (settings explanations). */
  subtitleLines?: number;
  title: string;
  trailing?: ReactNode;
}) {
  const theme = useAppTheme();
  const rowStyle = useRowStyle(last);
  const large = useLargeText();
  const text = (
    <>
      <Text numberOfLines={2} variant="rowTitle">
        {title}
      </Text>
      {subtitle ? (
        <Text numberOfLines={subtitleLines || undefined} variant="secondary" tone="muted">
          {subtitle}
        </Text>
      ) : null}
      {detail ? <View style={styles.rowDetail}>{detail}</View> : null}
    </>
  );
  const end = (
    <>
      {trailing}
      {chevron ? <Icon color={theme.color.muted} ios="chevron.right" md="chevron_right" scaleWithText size={14} /> : null}
    </>
  );
  const label = accessibilityLabel ?? [title, subtitle].filter(Boolean).join(", ");
  if (large) {
    // Large text: the leading mark above, the words across the whole row, the trailing element
    // under them; only the chevron stays beside the words. A word then has the row's full width.
    const words = (
      <View style={styles.largeWords}>
        <View accessible={!onPress} accessibilityLabel={onPress ? undefined : label} style={styles.rowText}>
          {text}
        </View>
        {chevron ? <Icon color={theme.color.muted} ios="chevron.right" md="chevron_right" scaleWithText size={14} /> : null}
      </View>
    );
    const stacked = (
      <View style={[rowStyle, styles.largeRow]}>
        {leading}
        {words}
        {trailing}
      </View>
    );
    if (!onPress) return stacked;
    return (
      <PressableScale accessibilityLabel={accessibilityLabel ?? title} accessibilityRole="button" onPress={onPress}>
        {stacked}
      </PressableScale>
    );
  }
  if (!onPress) {
    return (
      <View style={rowStyle}>
        {leading}
        <View accessible accessibilityLabel={label} style={styles.rowText}>
          {text}
        </View>
        {end}
      </View>
    );
  }
  return (
    <PressableScale accessibilityLabel={accessibilityLabel ?? title} accessibilityRole="button" onPress={onPress}>
      <View style={rowStyle}>
        {leading}
        <View style={styles.rowText}>{text}</View>
        {end}
      </View>
    </PressableScale>
  );
}

/** A 36pt square tile with an ink glyph on the inset fill: the leading mark of a row. */
export function IconTile({ icon }: { icon: IconNames }) {
  const theme = useAppTheme();
  return (
    <View importantForAccessibility="no-hide-descendants" style={[styles.iconTile, { backgroundColor: theme.color.inset, borderColor: theme.color.rule }]}>
      <Icon ios={icon.ios} md={icon.md} size={17} />
    </View>
  );
}

/**
 * A person: an initials circle, on paper or on the dark layer (`tone="dark"`), with a check badge
 * once they are marked.
 */
export function Avatar({ checked, name, size = 40, tone = "light" }: { checked?: boolean; name: string; size?: number; tone?: "light" | "dark" }) {
  const theme = useAppTheme();
  const dark = tone === "dark";
  return (
    <View importantForAccessibility="no-hide-descendants" style={{ height: size, width: size }}>
      <View
        style={{
          alignItems: "center",
          backgroundColor: dark ? theme.color.darkRaised : theme.color.inset,
          borderColor: dark ? theme.color.darkEdge : theme.color.border,
          borderRadius: size / 2,
          borderWidth: 1,
          height: size,
          justifyContent: "center",
          width: size,
        }}
      >
        <Text
          maxFontSizeMultiplier={INITIALS_MAX_SCALE}
          numberOfLines={1}
          style={{ fontSize: Math.round(size * 0.36), lineHeight: Math.round(size * 0.44) }}
          tone={dark ? "onDark" : "ink"}
          variant="label"
        >
          {initials(name)}
        </Text>
      </View>
      {/* Always mounted when it can show, so a row scrolling into view does not replay the fade;
          only a change does. Marking is the most frequent tap in Connect, so the badge only fades
          (150 ms ease-out): no scale, no overshoot, nothing that moves under reduced motion. */}
      {checked === undefined ? null : (
        <Animated.View style={[styles.badge, { backgroundColor: theme.color.surface, borderColor: theme.color.border, opacity: checked ? 1 : 0, ...BADGE_FADE }]}>
          <Icon color={theme.color.success} ios="checkmark" md="check" size={11} />
        </Animated.View>
      )}
    </View>
  );
}

/**
 * The initials grow with the text only as far as two wide capitals ("MW") still fit inside the
 * circle; past that they would be cut ("RM" read as "RN"). The circle keeps its size: it sits in
 * rows and slots laid out around it, and the person's name is always written beside it.
 */
const INITIALS_MAX_SCALE = 1.4;

/** The check badge's fade, run as a Reanimated CSS transition on the UI thread. */
const BADGE_FADE = { transitionDuration: 150, transitionProperty: "opacity", transitionTimingFunction: "ease-out" } as const;

const styles = StyleSheet.create({
  badge: {
    alignItems: "center",
    borderRadius: 10,
    borderWidth: 1,
    height: 20,
    justifyContent: "center",
    position: "absolute",
    right: -4,
    top: -4,
    width: 20,
  },
  iconTile: {
    alignItems: "center",
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
    height: 36,
    justifyContent: "center",
    width: 36,
  },
  listCard: { paddingHorizontal: space.lg, paddingVertical: LIST_CARD_INSET },
  largeRow: { alignItems: "flex-start", flexDirection: "column", gap: space.sm },
  largeWords: { alignItems: "center", alignSelf: "stretch", flexDirection: "row", gap: space.sm },
  row: { alignItems: "center", flexDirection: "row", gap: space.md, paddingVertical: space.md },
  rowDetail: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, paddingTop: space.xs },
  rowText: { flex: 1, gap: 2 },
});
