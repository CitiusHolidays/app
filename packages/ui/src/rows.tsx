import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated from "react-native-reanimated";

import { Icon, type IconNames } from "./icon";
import { initials } from "./initials";
import { face, PressableScale, Surface, Text, useAppTheme } from "./primitives";
import { textScale, useLargeText } from "./text-size";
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
        borderTopLeftRadius: first ? radius : 0,
        borderTopRightRadius: first ? radius : 0,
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
  /** Lines before the subtitle truncates at the default size; 0 shows it all (settings explanations). Large text always shows it all. */
  subtitleLines?: number;
  title: string;
  trailing?: ReactNode;
}) {
  const rowStyle = useRowStyle(last);
  const large = useLargeText();
  // Without onPress the words are one accessibility element; with it the whole row is the button.
  const words = (
    <View accessible={onPress ? undefined : true} accessibilityLabel={onPress ? undefined : (accessibilityLabel ?? [title, subtitle].filter(Boolean).join(", "))} style={styles.rowText}>
      <RowWords detail={detail} large={large} subtitle={subtitle} subtitleLines={subtitleLines} title={title} />
    </View>
  );
  const mark = chevron ? <RowChevron /> : null;
  // Large text: the leading mark above, the words across the whole row, the trailing element
  // under them; only the chevron stays beside the words. A word then has the row's full width.
  const body = large ? (
    <View style={[rowStyle, styles.largeRow]}>
      {leading}
      <View style={styles.largeWords}>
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
    <PressableScale accessibilityLabel={accessibilityLabel ?? title} accessibilityRole="button" onPress={onPress}>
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
      <Text numberOfLines={large ? undefined : 2} variant="rowTitle">
        {title}
      </Text>
      {subtitle ? (
        <Text numberOfLines={subtitleLimit} variant="secondary" tone="muted">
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
  return <Icon color={theme.color.muted} ios="chevron.right" md="chevron_right" scaleWithText size={14} />;
}

/** A 36pt square tile with an ink glyph on the inset fill: the leading mark of a row. */
export function IconTile({ icon }: { icon: IconNames }) {
  const theme = useAppTheme();
  return (
    <View importantForAccessibility="no-hide-descendants" style={[styles.iconTile, { backgroundColor: theme.color.surface, borderColor: theme.color.border }]}>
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
 * Each person's own tint, from their name, so a row of faces is not one colour ("AT AT AT"): a
 * pale wash with dark initials of the same hue, or the reverse at night (7:1 or more either way).
 */
export function avatarTint(name: string, dark: boolean) {
  let sum = 0;
  for (let index = 0; index < name.length; index += 1) sum += name.charCodeAt(index) * (index + 3);
  const hue = (sum * 37) % 360;
  return dark ? { fill: `hsl(${hue}, 30%, 24%)`, ink: `hsl(${hue}, 45%, 86%)` } : { fill: `hsl(${hue}, 38%, 87%)`, ink: `hsl(${hue}, 45%, 26%)` };
}

/**
 * A person: an initials circle, on paper or on the dark layer (`tone="dark"`), with a check badge
 * once they are marked. `size` is the diameter at the default text size; at a larger one the circle
 * grows with its initials (`avatarSize`).
 */
export function Avatar({ checked, name, size = 40, tone = "light" }: { checked?: boolean; name: string; size?: number; tone?: "light" | "dark" }) {
  const theme = useAppTheme();
  const dark = tone === "dark" || theme.scheme === "dark";
  const diameter = useAvatarSize(size);
  const tint = avatarTint(name, dark);
  return (
    <View importantForAccessibility="no-hide-descendants" style={{ height: diameter, width: diameter }}>
      <View
        style={{
          alignItems: "center",
          backgroundColor: tint.fill,
          borderRadius: diameter / 2,
          height: diameter,
          justifyContent: "center",
          width: diameter,
        }}
      >
        <Text
          maxFontSizeMultiplier={INITIALS_MAX_SCALE}
          numberOfLines={1}
          style={[{ color: tint.ink, fontSize: Math.round(size * 0.36), lineHeight: Math.round(size * 0.44) }, face(theme, "semibold")]}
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
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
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
