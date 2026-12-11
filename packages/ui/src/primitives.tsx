import { createContext, type ReactNode, useContext } from "react";
import {
  ActivityIndicator,
  type Insets,
  Platform,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  Text as RNText,
  type TextProps as RNTextProps,
  type TextStyle,
  useWindowDimensions,
  View,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import { GestureHandlerRootView, GestureDetector, useLongPressGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";

import { useColorSchemeLive } from "./color-scheme";
import { EASE_OUT } from "./entrances";
import { MotionPreference, useReducedMotion } from "./reduced-motion";
import { textScale, useLargeText } from "./text-size";
import { type AppTheme, citius, type Face, type FontRole, motion, type SansRole, space, type ThemePair, type TypeScale } from "./tokens";

/**
 * The style that draws one embedded face. Android registers each family with its weights (the
 * expo-font plugin's object syntax), so it takes the family and the weight; iOS and the web
 * preview name the face itself by its PostScript name, so no weight is synthesised on top.
 */
export function faceStyle(font: Face) {
  return Platform.OS === "android" ? { fontFamily: font.family, fontWeight: font.weight } : { fontFamily: font.postScriptName };
}

/** The style for one font role, in the theme's script (Allo, or Noto Sans Devanagari for Indic). */
export function face(theme: AppTheme, role: FontRole) {
  return faceStyle(theme.font[role]);
}

const isSans = (role: FontRole): role is SansRole => role === "regular" || role === "medium" || role === "semibold";

const ThemeContext = createContext<AppTheme | null>(null);

/** The phone's text size (font scale), read once by the theme so every text need not listen. */
const FontScaleContext = createContext(1);

export function ThemeProvider({ children, theme }: { children: ReactNode; theme: AppTheme }) {
  // The outermost theme also carries the live Reduce Motion setting to Reanimated (one per app).
  const outermost = useContext(ThemeContext) === null;
  const { fontScale } = useWindowDimensions();
  return (
    <ThemeContext.Provider value={theme}>
      <FontScaleContext.Provider value={fontScale}>
        {outermost ? <MotionPreference /> : null}
        {children}
      </FontScaleContext.Provider>
    </ThemeContext.Provider>
  );
}

/**
 * The app's light or dark theme, following the phone's appearance live (see `color-scheme.ts`).
 * The app's `userInterfaceStyle` (app.json) decides whether the phone's setting reaches the app:
 * "light" keeps it light.
 */
export function useSchemeTheme(themes: ThemePair): AppTheme {
  return useColorSchemeLive() === "dark" ? themes.dark : themes.light;
}

export function useAppTheme(): AppTheme {
  const theme = useContext(ThemeContext);
  if (!theme) {
    throw new Error("useAppTheme needs a ThemeProvider");
  }
  return theme;
}

type Tone = "ink" | "muted" | "accent" | "primary" | "success" | "warning" | "danger" | "onPrimary" | "onDark" | "onDarkMuted";

export interface TextProps extends RNTextProps {
  variant?: keyof TypeScale;
  tabular?: boolean;
  tone?: Tone;
}

/**
 * Text with a type role. Dynamic Type stays on; only display figures are capped.
 * - `tabular` text is figures: Allo with tabular numbers, in every script.
 * - Display-face roles (display, title) take the full width of their column and are aligned with
 *   `textAlign`. Shrink-wrapped, Android measured a serif title narrower than it draws and cut its
 *   last word ("You're all set" drew as "You're all"); a box as wide as its parent leaves nothing
 *   to mismeasure. A style passed in can still set `alignSelf`.
 */
export function Text(props: TextProps) {
  const theme = useAppTheme();
  // iOS draws the display face from its descent up, so its first line needs headroom (see below).
  if (Platform.OS === "ios" && theme.type[props.variant ?? "body"].fontFamily === "display") return <DisplayText {...props} />;
  return <RoleText {...props} />;
}

/**
 * A text size change reaches text already on screen. On iOS, React Native 0.88 (Fabric) hands the
 * new size to the screen's root but measures again only when the screen's own size changes, so a
 * text already laid out keeps its old size until it is drawn afresh ("Expenses" stayed small while
 * Inbox, opened after, was large). Keyed by the text size, each text is drawn afresh when it
 * changes, and that new layout pass also re-measures every other text on the screen.
 */
function RoleText({ children, style, tabular, tone = "ink", variant = "body", ...rest }: TextProps) {
  const theme = useAppTheme();
  const fontScale = useContext(FontScaleContext);
  const scale = theme.type[variant];
  const role = scale.fontFamily;
  const font = role ? (tabular && isSans(role) ? theme.figures[role] : theme.font[role]) : null;
  return (
    <RNText
      key={fontScale}
      maxFontSizeMultiplier={scale.maxFontSizeMultiplier}
      style={[
        {
          color: theme.color[tone],
          fontSize: scale.fontSize,
          letterSpacing: scale.letterSpacing,
          lineHeight: scale.lineHeight,
          textTransform: scale.uppercase ? "uppercase" : undefined,
        },
        role === "display" ? styles.fullWidth : null,
        font ? faceStyle(font) : { fontWeight: scale.fontWeight },
        tabular ? styles.tabular : null,
        style,
      ]}
      {...rest}
    >
      {children}
    </RNText>
  );
}

/**
 * Halant, the display face: its tallest marks (an accented capital) rise 0.97 em above the
 * baseline, and its descent is 0.486 em (the font's own metrics).
 */
const DISPLAY_TOP_EM = 0.97;
const DISPLAY_DESCENT_EM = 0.486;

/**
 * How much room a display line needs above its line box on iOS. A line height shorter than the
 * font's own (Halant's is 1.575 em) is set from the descent up, so the top of a tall letter stands
 * above the line box and the text view cuts it off ("Bali" lost the tops of its B and l at 46 on
 * 50). Scaled with the text, up to the role's cap.
 */
export function displayHeadroom(fontSize: number, lineHeight: number, scale: number) {
  return Math.max(0, Math.ceil(((DISPLAY_TOP_EM + DISPLAY_DESCENT_EM) * fontSize - lineHeight) * scale));
}

/** A margin or padding from a flattened style, when it is a plain number. */
function edge(style: TextStyle, side: "margin" | "padding") {
  const value = style[`${side}Top`] ?? style[`${side}Vertical`] ?? style[side];
  return typeof value === "number" ? value : 0;
}

/**
 * Display type on iOS: the text box reaches up by the headroom (padding) and is pulled back up by
 * as much (a negative margin), so the tall letters draw inside the box while every line stays
 * exactly where it was laid out.
 */
function DisplayText(props: TextProps) {
  const theme = useAppTheme();
  const fontScale = useContext(FontScaleContext);
  const scale = theme.type[props.variant ?? "body"];
  const own = StyleSheet.flatten(props.style) ?? {};
  const room = displayHeadroom(own.fontSize ?? scale.fontSize, own.lineHeight ?? scale.lineHeight, textScale(fontScale, props.maxFontSizeMultiplier ?? scale.maxFontSizeMultiplier));
  if (!room) return <RoleText {...props} />;
  return <RoleText {...props} style={[props.style, { marginTop: edge(own, "margin") - room, paddingTop: edge(own, "padding") + room }]} />;
}

export interface SurfaceProps extends ViewProps {
  /** card: the resting card. hero: the screen's answer block. inset: a panel inside a card. */
  variant?: "card" | "hero" | "inset";
}

/** Flat surfaces: a fill one step off the ground and a hairline, never a shadow. */
export function Surface({ style, variant = "card", ...rest }: SurfaceProps) {
  const theme = useAppTheme();
  const look = {
    card: { backgroundColor: theme.color.card, borderRadius: theme.radius.surface, padding: space.lg },
    hero: { backgroundColor: theme.color.card, borderRadius: theme.radius.hero, padding: space.xl - 4 },
    inset: { backgroundColor: theme.color.inset, borderRadius: theme.radius.inset, padding: space.md },
  }[variant];
  return (
    <View
      style={[
        { borderColor: variant === "inset" ? theme.color.rule : theme.color.border, borderWidth: StyleSheet.hairlineWidth },
        look,
        style,
      ]}
      {...rest}
    />
  );
}

/** React Native's Pressable shows a press for at least this long, so a quick tap still reads. */
const MIN_PRESS_MS = 130;
/** About one touch slop: past it the finger is scrolling, not pressing, so the press look lets go. */
const PRESS_SLOP = 10;
/** The press look never turns into a long press: the gesture only reports touch-down and lift. */
const NEVER = 2 ** 31 - 1;

function gestureSlop(hitSlop: PressableProps["hitSlop"]) {
  if (hitSlop == null) return undefined;
  if (typeof hitSlop === "number") return hitSlop;
  const { bottom, left, right, top }: Insets = hitSlop;
  return { bottom, left, right, top };
}

export interface PressableScaleProps extends Omit<PressableProps, "style"> {
  children: ReactNode;
  /**
   * Layout for the touch area itself (flex, width), for items laid out in a row; the touch area
   * then fills it. Without it the touch area is the size of what it holds.
   */
  outerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
}

/**
 * Press feedback: scale 0.97 in 120ms on press-in, 160ms back, shown for at least 130ms.
 *
 * Reduced motion drops the scale and dims the press to 0.7 opacity instead (EM1, the rule for every
 * pressable): a press scale is not vestibular, but the dim is clearer feedback than no change, and
 * it keeps the press visible without any movement.
 *
 * The look starts on the UI thread: a Gesture Handler gesture sees the finger land and sets a
 * shared value, so it shows at once even while the JS thread is busy. The gesture never activates,
 * so it never takes the touch: React Native's Pressable still owns onPress, accessibility, hitSlop,
 * press retention and cancelling when a list scrolls. Moving past about one touch slop (a scroll)
 * lets the look go.
 *
 * The component brings its own GestureHandlerRootView; under an app-level root it does nothing.
 */
export function PressableScale({
  children,
  disabled,
  hitSlop,
  outerStyle,
  style,
  testID,
  ...rest
}: PressableScaleProps) {
  const reduced = useReducedMotion();
  const pressed = useSharedValue(0);
  const pressedAt = useSharedValue(0);
  const gesture = useLongPressGesture({
    cancelsTouchesInView: false,
    enabled: !disabled,
    hitSlop: gestureSlop(hitSlop),
    maxDistance: PRESS_SLOP,
    minDuration: NEVER,
    onBegin: () => {
      "worklet";
      pressedAt.set(Date.now());
      pressed.set(1);
    },
    onFinalize: () => {
      "worklet";
      const shown = Date.now() - pressedAt.get();
      pressed.set(withDelay(Math.max(0, MIN_PRESS_MS - shown), withTiming(0, { duration: 0 })));
    },
    testID: testID ? `${testID}-press` : undefined,
  });
  const look = useAnimatedStyle(() => {
    const down = pressed.get() === 1;
    const timing = { duration: down ? motion.pressIn : motion.pressRelease, easing: EASE_OUT };
    return {
      opacity: withTiming(disabled ? 0.5 : reduced && down ? 0.7 : 1, timing),
      transform: [{ scale: withTiming(!reduced && down ? motion.pressScale : 1, timing) }],
    };
  });
  return (
    <GestureHandlerRootView style={[styles.pressRoot, outerStyle]}>
      <GestureDetector gesture={gesture}>
        <Pressable
          disabled={disabled}
          hitSlop={hitSlop}
          pressRetentionOffset={12}
          style={outerStyle ? styles.pressArea : null}
          testID={testID}
          {...rest}
        >
          <Animated.View style={[style, look]}>{children}</Animated.View>
        </Pressable>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

export interface ButtonProps extends Omit<PressableScaleProps, "children"> {
  busy?: boolean;
  icon?: ReactNode;
  label: string;
  variant?: "primary" | "secondary" | "danger";
}

/**
 * The most a button's corners round: half its one-line height, so a one-line button is a pill and
 * a label that wraps at a large text size makes a rounded rectangle, not a blob that cuts its words.
 */
const BUTTON_MAX_RADIUS = 24;

/** Pill buttons in pairs: filled primary, white secondary with a hairline, red for destruction. */
export function Button({ busy, disabled, icon, label, variant = "primary", ...rest }: ButtonProps) {
  const theme = useAppTheme();
  // At large text the label takes most of the side padding, so a long word fits on its line
  // ("Take headcount" at AX5 broke as "headcoun / t").
  const large = useLargeText();
  const primary = variant !== "secondary";
  const fill = variant === "danger" ? theme.color.danger : theme.color.primary;
  return (
    <PressableScale
      accessibilityLabel={rest.accessibilityLabel ?? label}
      accessibilityRole="button"
      accessibilityState={{ busy: Boolean(busy), disabled: Boolean(disabled || busy) }}
      disabled={disabled || busy}
      style={{
        alignItems: "center",
        backgroundColor: primary ? fill : theme.color.surface,
        borderColor: primary ? fill : theme.color.border,
        borderRadius: Math.min(theme.radius.chip, BUTTON_MAX_RADIUS),
        borderWidth: 1,
        flexDirection: "row",
        gap: space.sm,
        justifyContent: "center",
        minHeight: Math.max(48, theme.minTarget),
        paddingHorizontal: large ? space.sm : space.lg + 4,
        paddingVertical: space.sm,
      }}
      {...rest}
    >
      {busy ? <ActivityIndicator color={primary ? theme.color.onPrimary : theme.color.ink} /> : icon}
      <Text style={styles.buttonLabel} variant="bodyStrong" tone={primary ? "onPrimary" : "ink"}>
        {label}
      </Text>
    </PressableScale>
  );
}

export type StatusKind = "good" | "attention" | "danger" | "neutral" | "live";

/** What a status pill shows; screens build one from a record's state and spread it in. */
export interface StatusPillProps {
  kind: StatusKind;
  label: string;
}

/**
 * A pale pill with ink of the same hue and a shape marker, so the state reads without colour:
 * check for done, exclamation for attention, a dashed ring for pending, a dot for live.
 */
export function StatusPill({ kind, label }: StatusPillProps) {
  const theme = useAppTheme();
  const look = {
    attention: { bg: theme.color.warningSoft, fg: "warning" as const, mark: "!" },
    danger: { bg: theme.color.dangerSoft, fg: "danger" as const, mark: "!" },
    good: { bg: theme.color.successSoft, fg: "success" as const, mark: "✓" },
    live: { bg: "transparent", fg: "ink" as const, mark: "dot" },
    neutral: { bg: "transparent", fg: "muted" as const, mark: "ring" },
  }[kind];
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{
        alignItems: "center",
        alignSelf: "flex-start",
        backgroundColor: look.bg,
        borderColor: kind === "live" || kind === "neutral" ? theme.color.border : "transparent",
        borderRadius: theme.radius.chip,
        // A live pill sits among the trip's outlined chips, so it takes their outline and size.
        borderWidth: kind === "live" ? 1 : StyleSheet.hairlineWidth,
        flexDirection: "row",
        flexShrink: 0,
        gap: 6,
        // Never wider than its line: where a pill has a line to itself (stacked under a name at a
        // large text size) a long state wraps inside it rather than losing its end.
        maxWidth: "100%",
        minHeight: kind === "live" ? 30 : 26,
        paddingHorizontal: kind === "live" ? 12 : 10,
        paddingVertical: 2,
      }}
    >
      {look.mark === "dot" ? (
        <View style={{ backgroundColor: citius.green, borderRadius: 4, height: 7, width: 7 }} />
      ) : look.mark === "ring" ? (
        <View
          style={{ borderColor: theme.color.pending, borderRadius: 6, borderStyle: "dashed", borderWidth: 1.2, height: 11, width: 11 }}
        />
      ) : (
        <Text importantForAccessibility="no" variant="label" tone={look.fg}>
          {look.mark}
        </Text>
      )}
      <Text style={{ flexShrink: 1 }} variant="label" tone={look.fg}>
        {label}
      </Text>
    </View>
  );
}

export function Banner({ children, tone = "neutral" }: { children: ReactNode; tone?: StatusKind }) {
  const theme = useAppTheme();
  const background =
    tone === "attention"
      ? theme.color.warningSoft
      : tone === "good"
        ? theme.color.successSoft
        : tone === "danger"
          ? theme.color.dangerSoft
          : theme.color.card;
  return (
    <View
      accessibilityRole="summary"
      style={{
        backgroundColor: background,
        borderColor: tone === "neutral" ? theme.color.border : "transparent",
        borderRadius: theme.radius.inset,
        borderWidth: StyleSheet.hairlineWidth,
        gap: space.xs,
        padding: space.md + 2,
      }}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  // A label that wraps (large text) stays inside the button and centred under itself.
  buttonLabel: { flexShrink: 1, textAlign: "center" },
  fullWidth: { alignSelf: "stretch" },
  // The root and the touch area stand where the Pressable stood: the root takes outerStyle and the
  // touch area fills it. Only then: React Native lays out with Yoga's legacy errata
  // (StretchFlexBasis), under which a growing child of a content-sized column in a scroll view
  // takes the scroll's whole remaining height, so an unsized press area (a pill in a card) grew
  // its card by screens.
  pressArea: { flexGrow: 1 },
  pressRoot: {},
  tabular: { fontVariant: ["tabular-nums"] },
});
