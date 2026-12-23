import type { ReactNode } from "react";
import { Image, type ImageStyle, type StyleProp, StyleSheet, useWindowDimensions, View, type ViewProps, type ViewStyle } from "react-native";

import { ActionPill } from "./controls";
import { Icon, type IconNames } from "./icon";
import { face, Text, useAppTheme, useOneLine, WrappingTitle } from "./primitives";
import { Avatar, useAvatarSize } from "./rows";
import { useLargeText } from "./text-size";
import { space } from "./tokens";
import { capTop } from "./type-metrics";
import { useReducedTransparency } from "./use-reduced-transparency";

/**
 * The drawn objects shared by both apps. Each one is a static view (no live blur, no animation of its own), so it costs a
 * low-end phone nothing beyond its views.
 */

const PLANE_ORANGE = require("../assets/plane-orange.png");
const PLANE_GREEN = require("../assets/plane-green.png");
const LOGO = require("../assets/citius-logo.png");
const LOGO_WHITE = require("../assets/citius-logo-white.png");

/** The Citius wordmark, ink on paper or white on night (the logo's own two versions). */
export function Wordmark({ height = 22, tone }: { height?: number; tone?: "ink" | "white" }) {
  const theme = useAppTheme();
  const white = tone ? tone === "white" : theme.scheme === "dark";
  // The logo file is 360 x 128: its width follows its height.
  return (
    <Image
      accessibilityIgnoresInvertColors
      accessibilityLabel="Citius Holidays"
      accessible
      resizeMode="contain"
      source={white ? LOGO_WHITE : LOGO}
      style={{ height, width: Math.round((height * 360) / 128) }}
    />
  );
}

/** Where the paper plane sits in plane-orange.png (540 px square): its own box, in pixels. */
const PLANE_GLYPH = { box: 540, height: 146, left: 120, top: 195, width: 201 };

/** The logo's orange paper plane on its own, `height` points tall. */
export function PlaneGlyph({ height, style }: { height: number; style?: StyleProp<ViewStyle> }) {
  const scale = height / PLANE_GLYPH.height;
  const sheet = Math.round(PLANE_GLYPH.box * scale);
  return (
    <View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[styles.glyph, { height, width: Math.round(PLANE_GLYPH.width * scale) }, style]}>
      <Image
        source={PLANE_ORANGE}
        style={{ height: sheet, left: -Math.round(PLANE_GLYPH.left * scale), position: "absolute", top: -Math.round(PLANE_GLYPH.top * scale), width: sheet }}
      />
    </View>
  );
}

/**
 * Citius's paper plane beside a destination set in a display role: its top on the capitals' top
 * line and its height a third of the type's, growing with the text size as the type does (up to
 * the role's cap, or the title's own `maxScale` when it stops growing sooner).
 */
export function TitlePlane({ maxScale, variant }: { maxScale?: number; variant: "display" | "hero" }) {
  const theme = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const role = theme.type[variant];
  const scale = Math.min(fontScale, maxScale ?? role.maxFontSizeMultiplier ?? fontScale);
  const size = role.fontSize * scale;
  return <PlaneGlyph height={Math.round(size / 3)} style={{ marginTop: Math.round(capTop(size, role.lineHeight * scale)) }} />;
}

/**
 * The drawn cover for a trip with no photo: Citius night from top left with a low orange glow,
 * and the logo's two paper planes flying out of the top right. `planes` scales them for the
 * cover's size (1 on a 330 pt card, about 0.5 on a 150 pt band); at 0 it draws only the night.
 */
/**
 * How far in from the poster's right edge its planes reach, to the orange plane's nose (the
 * glyph starts 120 / 540 into its square image). Words beside the planes stop short of this.
 */
export function posterPlanesReach(planes: number): number {
  return Math.round((46 + 200 * (1 - PLANE_GLYPH.left / PLANE_GLYPH.box)) * planes);
}

export function NightPoster({ planes = 1, style }: { planes?: number; style?: StyleProp<ViewStyle> }) {
  const theme = useAppTheme();
  const size = Math.round(200 * planes);
  return (
    <View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[StyleSheet.absoluteFill, posterGround(theme.color), style]}>
      {size > 0 ? (
        <>
          <Image source={PLANE_ORANGE} style={[styles.plane, { height: size, right: Math.round(46 * planes), top: Math.round(-38 * planes), width: size }]} />
          <Image source={PLANE_GREEN} style={[styles.plane, { height: size * 0.8, right: Math.round(-34 * planes), top: Math.round(-6 * planes), width: size * 0.8 }]} />
        </>
      ) : null}
    </View>
  );
}

/** The poster's ground as one view's own background: the sky's gradient and the glow under it. */
function posterGround(color: { ember: string; emberClear: string; navy: string; navyGlow: string }): ViewStyle {
  return {
    backgroundColor: color.navy,
    backgroundImage: `radial-gradient(120% 80% at 85% 110%, ${color.ember}, ${color.emberClear} 60%), linear-gradient(160deg, ${color.navyGlow} 0%, ${color.navy} 70%)`,
  } as ViewStyle;
}

export type StateShapeKind = "done" | "now" | "todo";

/**
 * State by shape, quiet beside its words: a filled green disc with a tick for done, an open ring
 * lit orange on its top right for now, a dashed ring for still to come.
 * The words beside it carry the state for a screen reader, so the shape is a picture.
 */
export function StateShape({ kind, size = 24 }: { kind: StateShapeKind; size?: number }) {
  const theme = useAppTheme();
  const round = { borderRadius: size / 2, height: size, width: size };
  if (kind === "done") {
    return (
      <View importantForAccessibility="no-hide-descendants" style={[styles.shape, round, { backgroundColor: theme.color.success }]}>
        <Icon color={theme.color.raised} ios="checkmark" md="check" size={Math.round(size * 0.6)} weight="bold" />
      </View>
    );
  }
  if (kind === "now") {
    return (
      <View
        importantForAccessibility="no-hide-descendants"
        style={[
          round,
          { borderColor: theme.color.line, borderRightColor: theme.color.nowMark, borderTopColor: theme.color.nowMark, borderWidth: 2, transform: [{ rotate: "-20deg" }] },
        ]}
      />
    );
  }
  return <View importantForAccessibility="no-hide-descendants" style={[round, { borderColor: theme.color.pending, borderStyle: "dashed", borderWidth: 1.6 }]} />;
}

/**
 * A three-step signal meter (board pick 22): 1 to 3 bars lit in the state's colour, the rest
 * unlit. Quiet beside a row; the words under it say the state.
 */
export function SignalMeter({ color, level }: { color: string; level: 0 | 1 | 2 | 3 }) {
  const theme = useAppTheme();
  return (
    <View importantForAccessibility="no-hide-descendants" style={styles.meter}>
      {[7, 10.5, 14].map((height, index) => (
        <View key={height} style={[styles.meterBar, { backgroundColor: index < level ? color : theme.color.tickOff, height }]} />
      ))}
    </View>
  );
}

/** The resting card. */
export function Raised({ children, padding = space.lg + 4, style, ...rest }: ViewProps & { padding?: number }) {
  const theme = useAppTheme();
  return (
    <View
      style={[{ backgroundColor: theme.color.raised, borderRadius: theme.radius.card, boxShadow: theme.elevation.rest, padding }, style]}
      {...rest}
    >
      {children}
    </View>
  );
}

/** Each face keyed by its name and how many times that name came before it ("Asha Rao#2"), as two travellers can share a name. */
function faceKeys(names: readonly string[]) {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return { first: seen.size === 1 && count === 1, key: `${name}#${count}`, name };
  });
}

/**
 * Faces in a row, each overlapping the last by a quarter (the up-next card's people, a party on a
 * photo), with a quiet count of the rest. `onPhoto` rings each face in the photo's foot. The faces
 * grow with the text (Avatar), so the ring and the overlap grow with them. With a `label` the row
 * is read as one ("3 still to mark"); without one it is decoration beside words that say it.
 */
export function AvatarStack({ label, more, names, onPhoto, size = 28 }: { label?: string; more?: string; names: readonly string[]; onPhoto?: boolean; size?: number }) {
  const theme = useAppTheme();
  const grown = useAvatarSize(size);
  const a11y = label ? { accessibilityLabel: label, accessible: true } : { accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" as const };
  return (
    <View style={styles.stack} {...a11y}>
      <View style={styles.faces}>
        {faceKeys(names).map(({ first, key, name }) => (
          <View key={key} style={{ borderColor: onPhoto ? theme.color.foot : theme.color.raised, borderRadius: grown, borderWidth: 2, marginLeft: first ? 0 : -Math.round(grown / 3.5) }}>
            <Avatar name={name} size={size} tone={onPhoto ? "dark" : "light"} />
          </View>
        ))}
      </View>
      {more ? (
        <Text style={[styles.stackMore, onPhoto ? { color: theme.color.onPhotoMuted } : null]} tone="quiet" variant="meta">
          {more}
        </Text>
      ) : null}
    </View>
  );
}

export interface UpNextProps {
  /** One pill action at the card's foot ("See the day", "Directions"). */
  action?: { icon: IconNames; label: string; onPress: () => void };
  /** Lines under the meta (the rest of the day, the day after). */
  children?: ReactNode;
  /** The hero: a time ("15:30") in the figure face, or a day ("Day 6") in the title face. */
  figure: string;
  /** Beside the figure, on its baseline ("in 40 min", "today"). */
  figureNote?: string | null;
  /** The card's label ("Up next", "Today"). */
  label: string;
  /** What is on now or next (Citius's card always is): the label takes the orange dot and the "now" ink. */
  live?: boolean;
  meta?: string | null;
  /** Around the words, when the card has more room than the usual 20. */
  padding?: number;
  /** Who it is for, as faces, and the count of the rest ("+297"); `label` reads the row as one. */
  people?: { label?: string; more?: string; names: readonly string[] };
  testID?: string;
  title?: string | null;
}

/** Whether the hero is a time ("15:30"), read as a figure; a day ("Day 6") is a name, set as a title. */
const isTime = (figure: string) => /^\d/.test(figure);

/** The hero and its note, on one baseline. */
function UpNextFigure({ figure, note }: { figure: string; note?: string | null }) {
  const theme = useAppTheme();
  const oneLine = useOneLine("body");
  return (
    <View style={styles.upFigure}>
      {isTime(figure) ? (
        <Text tabular variant="figure">
          {figure}
        </Text>
      ) : (
        <Text style={styles.upDay} variant="dayTitle">
          {figure}
        </Text>
      )}
      {note ? (
        <Text style={[oneLine, face(theme, "medium")]} tone="quiet" variant="secondary">
          {note}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Up next (board pick 23): the label and a clock at the top, the time as the light hero figure (a
 * day in the title face) with its note on the baseline, the title, one muted line, then the people it is for and one pill
 * action.
 */
export function UpNextCard({ action, children, figure, figureNote, label, live, meta, padding, people, testID, title }: UpNextProps) {
  const theme = useAppTheme();
  const large = useLargeText();
  const oneLine = useOneLine("body");
  return (
    <Raised padding={padding} testID={testID}>
      <View style={styles.upHead}>
        <View style={styles.upLabel}>
          {live ? <View style={[styles.liveDot, { backgroundColor: theme.color.nowMark }]} /> : null}
          <Text accessibilityRole="header" style={[oneLine, face(theme, live ? "semibold" : "medium")]} tone={live ? "now" : "quiet"} variant="secondary">
            {label}
          </Text>
        </View>
        <Icon color={theme.color.quiet} ios="clock" md="schedule" size={20} />
      </View>
      <View accessible style={styles.upWords}>
        <UpNextFigure figure={figure} note={figureNote} />
        {title ? (
          <WrappingTitle style={styles.upTitle}>{title}</WrappingTitle>
        ) : null}
        {meta ? (
          <Text tone="quiet" variant="secondary">
            {meta}
          </Text>
        ) : null}
      </View>
      {children ? <View style={styles.upMore}>{children}</View> : null}
      {people || action ? (
        <View style={[styles.upFoot, large ? styles.upFootLarge : null]}>
          {people ? <AvatarStack label={people.label} more={people.more} names={people.names} /> : <View />}
          {/* At the largest text the pill's label wraps inside the card instead of pushing past its edge. */}
          {action ? (
            <View style={styles.footAction}>
              <ActionPill icon={action.icon} label={action.label} onPress={action.onPress} />
            </View>
          ) : null}
        </View>
      ) : null}
    </Raised>
  );
}

/**
 * A navy card for over a photo or the drawn map only: the picture just shows through it. Under
 * Reduce Transparency it is solid. On the page use `Surface variant="panel"`.
 */
export function DarkGlass({ children, style, ...rest }: ViewProps) {
  return (
    <View style={[useDarkGlass(), style]} {...rest}>
      {children}
    </View>
  );
}

/** Dark glass's own look, for a pressable card that wears it (the plan's stop pager). */
export function useDarkGlass(): StyleProp<ViewStyle> {
  const theme = useAppTheme();
  const solid = useReducedTransparency();
  return [styles.darkGlass, { backgroundColor: solid ? theme.color.navy : theme.color.mapCard, borderRadius: theme.radius.inner }];
}

/** A small round cut-out stand-in: the plane in a ring, the pass card's mark (board pick 14). */
export function PlaneSeal({ size = 56 }: { size?: number }) {
  const theme = useAppTheme();
  return (
    <View importantForAccessibility="no-hide-descendants" style={[styles.seal, { borderColor: theme.color.line, borderRadius: size / 2, height: size, width: size }]}>
      <PlaneGlyph height={Math.round(size * 0.3)} />
    </View>
  );
}

const styles = StyleSheet.create({
  darkGlass: { boxShadow: "inset 0px 0px 0px 1px rgba(255, 255, 255, 0.08)", padding: space.lg },
  faces: { flexDirection: "row" },
  footAction: { maxWidth: "100%" },
  glyph: { overflow: "hidden" },
  liveDot: { borderRadius: 4, height: 8, width: 8 },
  meter: { alignItems: "flex-end", flexDirection: "row", gap: 2, height: 14 },
  meterBar: { borderRadius: 1.5, width: 4 },
  plane: { opacity: 0.9, position: "absolute" } as ImageStyle,
  seal: { alignItems: "center", borderWidth: 1, justifyContent: "center" },
  shape: { alignItems: "center", justifyContent: "center" },
  // Never wider than its row: at large text the count wraps under itself instead of running off the card.
  stack: { alignItems: "center", flexDirection: "row", gap: space.sm, maxWidth: "100%" },
  stackMore: { flexShrink: 1 },
  // Its own width, on the note's baseline: a title is as wide as its column unless told otherwise.
  upDay: { alignSelf: "baseline", flexShrink: 1 },
  upFigure: { alignItems: "baseline", columnGap: space.sm, flexDirection: "row", flexWrap: "wrap" },
  upFoot: { alignItems: "center", flexDirection: "row", gap: space.md, justifyContent: "space-between", paddingTop: space.md + 2 },
  upFootLarge: { alignItems: "flex-start", flexDirection: "column" },
  upHead: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  upLabel: { alignItems: "center", flexDirection: "row", gap: space.sm },
  upMore: { gap: 2, paddingTop: 2 },
  upTitle: { paddingTop: space.xs },
  upWords: { gap: 2, paddingTop: space.xs },
});
