import type { ReactNode } from "react";
import { Image, type ImageStyle, Platform, type StyleProp, StyleSheet, useWindowDimensions, View, type ViewProps, type ViewStyle } from "react-native";

import { ActionPill } from "./controls";
import { Icon, type IconNames } from "./icon";
import { Text, useAppTheme } from "./primitives";
import { Avatar, useAvatarSize } from "./rows";
import { useLargeText } from "./text-size";
import { space } from "./tokens";
import { useReducedTransparency } from "./use-reduced-transparency";

/**
 * Direction A, "Field guide": the drawn objects the picked references are made of, shared by
 * both apps. Each one is a static view (no live blur, no animation of its own), so it costs a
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

/** Halant, the display face, in ems: its ascent and descent, and its capitals' height. */
const HALANT = { ascent: 1.089, cap: 0.66, descent: 0.486 };

/** Allo, the interface face, in ems: its ascent and descent. */
const ALLO = { ascent: 0.96875, descent: 0.2412 };

/**
 * How far above the bottom of its line a line of text sets its baseline, for the display face
 * (Halant) or the interface face (Allo). iOS sets a line from its descent up; Android centres the
 * font's box in the line. Two texts of different sizes laid out bottom to bottom share a baseline
 * when the smaller is raised by the difference.
 */
export function baselineDrop(face: "display" | "sans", fontSize: number, lineHeight: number, os: string = Platform.OS) {
  const metrics = face === "display" ? HALANT : ALLO;
  if (os === "ios") return metrics.descent * fontSize;
  return (lineHeight - (metrics.ascent + metrics.descent) * fontSize) / 2 + metrics.descent * fontSize;
}

/**
 * How far below the top of a display line its capitals start. iOS sets a display line from its
 * descent up (see `displayHeadroom`); Android centres the font's box in the line.
 */
export function capTop(fontSize: number, lineHeight: number, os: string = Platform.OS) {
  if (os === "ios") return lineHeight - (HALANT.descent + HALANT.cap) * fontSize;
  return lineHeight / 2 - ((HALANT.ascent + HALANT.descent) / 2 - (HALANT.ascent - HALANT.cap)) * fontSize;
}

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
export function TitlePlane({ maxScale, variant }: { maxScale?: number; variant: "display" | "hero" | "poster" }) {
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
function posterGround(color: { photoBase: string; posterGlow: string; posterGlowClear: string; posterSky: string }): ViewStyle {
  return {
    backgroundColor: color.photoBase,
    backgroundImage: `radial-gradient(120% 80% at 85% 110%, ${color.posterGlow}, ${color.posterGlowClear} 60%), linear-gradient(160deg, ${color.posterSky} 0%, ${color.photoBase} 70%)`,
  } as ViewStyle;
}

export type StateShapeKind = "done" | "now" | "todo";

/**
 * State by shape (board pick 19), quiet beside its words: a filled Citius-blue disc with a tick
 * for done, an open ring lit orange on its top right for now, a dashed ring for still to come.
 * The words beside it carry the state for a screen reader, so the shape is a picture.
 */
export function StateShape({ kind, size = 24 }: { kind: StateShapeKind; size?: number }) {
  const theme = useAppTheme();
  const round = { borderRadius: size / 2, height: size, width: size };
  if (kind === "done") {
    return (
      <View importantForAccessibility="no-hide-descendants" style={[styles.shape, round, { backgroundColor: theme.color.accent }]}>
        <Icon color={theme.color.ground} ios="checkmark" md="check" size={Math.round(size * 0.6)} weight="bold" />
      </View>
    );
  }
  if (kind === "now") {
    return (
      <View
        importantForAccessibility="no-hide-descendants"
        style={[
          round,
          { borderColor: theme.color.border, borderRightColor: theme.color.live, borderTopColor: theme.color.live, borderWidth: 2, transform: [{ rotate: "-20deg" }] },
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

/**
 * The resting card of Direction A: raised paper with its three-layer shadow, or (`glass`) the
 * framed glass widget borrowed from Direction B (board pick 39): a thick frosted rim around the
 * same paper pane. Under Reduce Transparency the rim is solid.
 */
export function Raised({ children, material = "raised", padding = space.lg + 4, style, ...rest }: ViewProps & { material?: "raised" | "glass"; padding?: number }) {
  const theme = useAppTheme();
  const solid = useReducedTransparency();
  const pane = { backgroundColor: theme.color.card, borderRadius: theme.radius.surface, padding };
  if (material === "glass") {
    return (
      <View
        style={[
          styles.rim,
          {
            backgroundColor: solid ? theme.color.border : theme.color.glassRim,
            borderColor: theme.color.glassRimEdge,
            borderRadius: theme.radius.surface + RIM,
            // A faint outer line, so the pale rim reads as an object on the pale ground.
            boxShadow: `0px 0px 0px 0.5px ${theme.color.chromeEdge}, ${theme.elevation.raised}`,
          },
          style,
        ]}
        {...rest}
      >
        <View style={pane}>{children}</View>
      </View>
    );
  }
  return (
    <View style={[pane, { boxShadow: theme.elevation.raised }, style]} {...rest}>
      {children}
    </View>
  );
}

/** The frosted rim's width around the up-next pane. */
const RIM = 6;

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
 * photo), with a quiet count of the rest. `onPhoto` rings each face in the photo's night. The faces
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
          <View key={key} style={{ borderColor: onPhoto ? "rgba(20, 16, 12, 0.6)" : theme.color.card, borderRadius: grown, borderWidth: 2, marginLeft: first ? 0 : -Math.round(grown / 3.5) }}>
            <Avatar name={name} size={size} tone={onPhoto ? "dark" : "light"} />
          </View>
        ))}
      </View>
      {more ? (
        <Text style={[styles.stackMore, onPhoto ? { color: theme.color.onPhotoMuted } : null]} tone="muted" variant="meta">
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
  /** The hero: a time ("15:30") or a day ("Day 6"), light and large. */
  figure: string;
  /** Beside the figure, on its baseline ("in 40 min", "today"). */
  figureNote?: string | null;
  /** The card's label ("Up next", "Today"). */
  label: string;
  /** A trip under way: the label takes the live dot and the live ink. */
  live?: boolean;
  material?: "raised" | "glass";
  meta?: string | null;
  /** Who it is for, as faces, and the count of the rest ("+297"); `label` reads the row as one. */
  people?: { label?: string; more?: string; names: readonly string[] };
  testID?: string;
  title?: string | null;
}

/**
 * Up next (board pick 23): the label and a clock at the top, the time as the light hero figure
 * with its note on the baseline, the title, one muted line, then the people it is for and one pill
 * action. Raised paper by default; `material="glass"` frames it in Direction B's rim.
 */
export function UpNextCard({ action, children, figure, figureNote, label, live, material = "raised", meta, people, testID, title }: UpNextProps) {
  const theme = useAppTheme();
  const large = useLargeText();
  return (
    <Raised material={material} padding={space.lg + 4} testID={testID}>
      <View style={styles.upHead}>
        <View style={styles.upLabel}>
          {live ? <View style={[styles.liveDot, { backgroundColor: theme.color.live }]} /> : null}
          <Text accessibilityRole="header" style={styles.upLabelText} tone={live ? "warning" : "muted"} variant="meta">
            {label}
          </Text>
        </View>
        <Icon color={theme.color.muted} ios="clock" md="schedule" size={20} />
      </View>
      <View accessible style={styles.upWords}>
        <View style={styles.upFigure}>
          <Text tabular variant="answer">
            {figure}
          </Text>
          {figureNote ? (
            <Text style={styles.upNote} tone="muted" variant="meta">
              {figureNote}
            </Text>
          ) : null}
        </View>
        {title ? (
          <Text style={styles.upTitle} variant="rowTitle">
            {title}
          </Text>
        ) : null}
        {meta ? (
          <Text tone="muted" variant="secondary">
            {meta}
          </Text>
        ) : null}
      </View>
      {children ? <View style={styles.upMore}>{children}</View> : null}
      {people || action ? (
        <View style={[styles.upFoot, large ? styles.upFootLarge : null]}>
          {people ? <AvatarStack label={people.label} more={people.more} names={people.names} /> : <View />}
          {action ? <ActionPill icon={action.icon} label={action.label} onPress={action.onPress} /> : null}
        </View>
      ) : null}
    </Raised>
  );
}

/**
 * A dark card that carries its own scrim (board pick 17's pager card), for over a photo or the
 * drawn map only: warm night, translucent at its edges. Under Reduce Transparency it is solid.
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
  return [styles.darkGlass, { backgroundColor: solid ? theme.color.dark : theme.color.darkGlass, borderRadius: theme.radius.surface - 4 }];
}

/** A small round cut-out stand-in: the plane in a ring, the pass card's mark (board pick 14). */
export function PlaneSeal({ size = 56 }: { size?: number }) {
  const theme = useAppTheme();
  return (
    <View importantForAccessibility="no-hide-descendants" style={[styles.seal, { borderColor: theme.color.border, borderRadius: size / 2, height: size, width: size }]}>
      <PlaneGlyph height={Math.round(size * 0.3)} />
    </View>
  );
}

const styles = StyleSheet.create({
  darkGlass: { boxShadow: "inset 0px 0px 0px 1px rgba(255, 255, 255, 0.08)", padding: space.lg },
  faces: { flexDirection: "row" },
  glyph: { overflow: "hidden" },
  liveDot: { borderRadius: 4, height: 8, width: 8 },
  meter: { alignItems: "flex-end", flexDirection: "row", gap: 2, height: 14 },
  meterBar: { borderRadius: 1.5, width: 4 },
  plane: { opacity: 0.9, position: "absolute" } as ImageStyle,
  rim: { borderWidth: 1, padding: RIM },
  seal: { alignItems: "center", borderWidth: 1, justifyContent: "center" },
  shape: { alignItems: "center", justifyContent: "center" },
  // Never wider than its row: at large text the count wraps under itself instead of running off the card.
  stack: { alignItems: "center", flexDirection: "row", gap: space.sm, maxWidth: "100%" },
  stackMore: { flexShrink: 1 },
  upFigure: { alignItems: "baseline", columnGap: space.sm, flexDirection: "row", flexWrap: "wrap" },
  upFoot: { alignItems: "center", flexDirection: "row", gap: space.md, justifyContent: "space-between", paddingTop: space.md + 2 },
  upFootLarge: { alignItems: "flex-start", flexDirection: "column" },
  upHead: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  upLabel: { alignItems: "center", flexDirection: "row", gap: space.sm },
  upLabelText: { fontSize: 15, lineHeight: 20 },
  upMore: { gap: 2, paddingTop: 2 },
  upNote: { fontSize: 15, lineHeight: 20 },
  upTitle: { fontSize: 18, lineHeight: 24, paddingTop: space.xs },
  upWords: { gap: 2, paddingTop: space.xs },
});
