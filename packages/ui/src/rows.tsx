import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated from "react-native-reanimated";

import { Icon, type IconNames } from "./icon";
import { initials } from "./initials";
import { face, PressableScale, Surface, Text, useAppTheme, WrappingTitle } from "./primitives";
import { textScale, useLargeText } from "./text-size";
import { space } from "./tokens";

/**
 * The part of a row that takes the width the rest leaves, for one that stacks at large text. A width
 * of 0 that grows, not `flex: 1`: the phone's layout (Yoga) works a width out each time, but keeps
 * the flex basis of a view it lays out again, so the words' height in the stack became their least
 * width beside a button, and pushed it off the screen.
 */
export const REST_OF_ROW = { flexGrow: 1, width: 0 } as const;

/** A ListCard's padding above its first row and below its last. */
const LIST_CARD_INSET = 2;

/** A card that holds a list of rows separated by inset rules. */
export function ListCard({ children }: { children: ReactNode }) {
  return <Surface style={styles.listCard}>{children}</Surface>;
}

/**
 * One row's slice of a `ListCard`, for a virtualized list where each row is its own item: the
 * first slice draws the card's top edge and corners, the last its bottom, and stacked together
 * they draw the same card as a `ListCard` of the same rows. A shadow would show at every seam, so a
 * slice draws only the card's 1 pt edge, taken out of its own padding.
 */
export function ListCardCell({ children, first, last }: { children: ReactNode; first: boolean; last: boolean }) {
  const theme = useAppTheme();
  const radius = theme.radius.card;
  return (
    <View
      style={{
        backgroundColor: theme.color.raised,
        borderBottomLeftRadius: last ? radius : 0,
        borderBottomRightRadius: last ? radius : 0,
        borderBottomWidth: last ? 1 : 0,
        borderColor: theme.color.edge,
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderTopLeftRadius: first ? radius : 0,
        borderTopRightRadius: first ? radius : 0,
        borderTopWidth: first ? 1 : 0,
        // Android draws a bordered fill a hair short, so the page showed between two slices. Each one
        // runs 1 pt on, under the next; the list's own spacing does not change.
        marginBottom: last ? 0 : -1,
        paddingBottom: last ? LIST_CARD_INSET - 1 : 1,
        paddingHorizontal: space.lg - 1,
        paddingTop: first ? LIST_CARD_INSET - 1 : 0,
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
    { borderBottomColor: theme.color.line, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, minHeight: theme.density.row },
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
  /** Lines before the subtitle truncates at the default size; 0 shows it all (settings explanations). Large text always shows it all. */
  subtitleLines?: number;
  title: string;
  trailing?: ReactNode;
}) {
  const rowStyle = useRowStyle(last);
  const large = useLargeText();
  const spoken = accessibilityLabel ?? [title, subtitle].filter(Boolean).join(", ");
  // Without onPress the words are one accessibility element; with it the whole row is the button.
  const words = (
    <View accessible={onPress ? undefined : true} accessibilityLabel={onPress ? undefined : spoken} style={styles.rowText}>
      <RowWords detail={detail} large={large} subtitle={subtitle} subtitleLines={subtitleLines} title={title} />
    </View>
  );
  const mark = chevron ? <RowChevron /> : null;
  // Large text: the leading mark above, the words across the whole row, the trailing element
  // under them; only the chevron stays beside the words. A word then has the row's full width.
  // The key keeps the large words' box from being reused as the row's `rowText`: React Native's
  // layout (Yoga) keeps a reused box's flex basis, so its height in the column became the words'
  // least width in the row, and pushed the trailing element off the screen.
  const body = large ? (
    <View style={[rowStyle, styles.largeRow]}>
      {leading}
      <View key="large-words" style={styles.largeWords}>
        {words}
        {mark}
      </View>
      {trailing}
    </View>
  ) : (
    <View style={rowStyle}>
      {leading}
      {words}
      {trailing}
      {mark}
    </View>
  );
  if (!onPress) return body;
  return (
    <PressableScale accessibilityLabel={spoken} accessibilityRole="button" onPress={onPress}>
      {body}
    </PressableScale>
  );
}

/**
 * A row's title, subtitle and detail. Line limits are set for the default size; at a large text
 * size the row stacks and its words wrap whole instead ("Citius Holidays,…" at AX5).
 */
function RowWords({ detail, large, subtitle, subtitleLines, title }: { detail?: ReactNode; large: boolean; subtitle?: string; subtitleLines: number; title: string }) {
  const subtitleLimit = large || !subtitleLines ? undefined : subtitleLines;
  return (
    <>
      <WrappingTitle numberOfLines={large ? undefined : 2}>{title}</WrappingTitle>
      {subtitle ? (
        <Text numberOfLines={subtitleLimit} variant="secondary" tone="quiet">
          {subtitle}
        </Text>
      ) : null}
      {detail ? <View style={styles.rowDetail}>{detail}</View> : null}
    </>
  );
}

/** The trailing chevron of a row that opens something; it scales with the text beside it. */
function RowChevron() {
  const theme = useAppTheme();
  return <Icon color={theme.color.quiet} ios="chevron.right" md="chevron_right" scaleWithText size={14} />;
}

/** A 40 pt square tile with an ink glyph on the pale fill: the leading mark of a row. */
export function IconTile({ icon }: { icon: IconNames }) {
  const theme = useAppTheme();
  return (
    <View importantForAccessibility="no-hide-descendants" style={[styles.iconTile, { backgroundColor: theme.color.fill, borderRadius: theme.radius.small }]}>
      <Icon ios={icon.ios} md={icon.md} size={17} />
    </View>
  );
}

/**
 * The initials grow with the phone's text up to `INITIALS_MAX_SCALE` and stop there: they are a
 * picture of the name, which is always written beside them in full. The circle grows by the same
 * factor, so two wide capitals ("MW") keep their room inside it at every text size and are never
 * cut ("RM" read as "RN").
 */
export const INITIALS_MAX_SCALE = 1.4;

/**
 * An avatar's drawn diameter at this font scale: its own size, grown with the text up to
 * `INITIALS_MAX_SCALE` (never smaller). A slot laid out around an avatar sizes itself from this.
 */
export function avatarSize(size: number, fontScale: number) {
  return Math.round(size * Math.max(1, textScale(fontScale, INITIALS_MAX_SCALE)));
}

/** `avatarSize` at the phone's current text size. */
export function useAvatarSize(size: number) {
  return avatarSize(size, useWindowDimensions().fontScale);
}

/**
 * A person: ink initials on the pale fill, on the card's own colour where they lie on a pale fill
 * themselves (`tone="onFill"`), or navy ones on a light disc over navy or a photo
 * (`tone="dark"`), so colour stays free for states and the name tells people apart. A check badge
 * shows once they are marked. `size` is the diameter at the default text size; at a larger one the circle
 * grows with its initials (`avatarSize`).
 */
export function Avatar({ checked, name, size = 40, tone = "light" }: { checked?: boolean; name: string; size?: number; tone?: "light" | "dark" | "onFill" }) {
  const theme = useAppTheme();
  const disc = { dark: theme.color.onNavy, light: theme.color.fill, onFill: theme.color.raised }[tone];
  const onNavy = tone === "dark";
  const diameter = useAvatarSize(size);
  return (
    <View importantForAccessibility="no-hide-descendants" style={{ height: diameter, width: diameter }}>
      <View
        style={{
          alignItems: "center",
          backgroundColor: disc,
          borderRadius: diameter / 2,
          height: diameter,
          justifyContent: "center",
          width: diameter,
        }}
      >
        <Text
          maxFontSizeMultiplier={INITIALS_MAX_SCALE}
          numberOfLines={1}
          style={[{ color: onNavy ? theme.color.navy : theme.color.ink, fontSize: Math.round(size * 0.36), lineHeight: Math.round(size * 0.44) }, face(theme, "semibold")]}
          variant="label"
        >
          {initials(name)}
        </Text>
      </View>
      {/* Always mounted when it can show, so a row scrolling into view does not replay the fade;
          only a change does. Marking is the most frequent tap in Connect, so the badge only fades
          (150 ms ease-out): no scale, no overshoot, nothing that moves under reduced motion. */}
      {checked === undefined ? null : (
        <Animated.View style={[styles.badge, { backgroundColor: theme.color.raised, borderColor: theme.color.line, opacity: checked ? 1 : 0, ...BADGE_FADE }]}>
          <Icon color={theme.color.success} ios="checkmark" md="check" size={11} />
        </Animated.View>
      )}
    </View>
  );
}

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
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  listCard: { paddingHorizontal: space.lg, paddingVertical: LIST_CARD_INSET },
  largeRow: { alignItems: "flex-start", flexDirection: "column", gap: space.sm },
  largeWords: { alignItems: "center", alignSelf: "stretch", flexDirection: "row", gap: space.sm },
  row: { alignItems: "center", flexDirection: "row", gap: space.md, paddingVertical: space.md },
  rowDetail: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, paddingTop: space.xs },
  rowText: { flex: 1, gap: 2 },
});
