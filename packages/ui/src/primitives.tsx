import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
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
import { textScale, useLargeText, wholeWordScale, wholeWordShrink } from "./text-size";
import { type AppTheme, motion, space, type ThemePair } from "./tokens";
import { displayRoom, heightsOf } from "./type-metrics";
import { type Face, type FigureRole, type FontRole, type TypeScale, typeSet } from "./typefaces";

/**
 * The style that draws one embedded face. Android registers each family with its weights (the
 * expo-font plugin's object syntax), so it takes the family and the weight; iOS and the web
 * preview name the face itself by its PostScript name, so no weight is synthesised on top.
 */
export function faceStyle(font: Face) {
  return Platform.OS === "android" ? { fontFamily: font.family, fontWeight: font.weight } : { fontFamily: font.postScriptName };
}

/** The style for one font role, in the theme's script. */
export function face(theme: AppTheme, role: FontRole) {
  return faceStyle(theme.font[role]);
}

const hasFigures = (role: FontRole): role is FigureRole => role !== "display";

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

type Tone =
  | "ink" | "quiet" | "link" | "chosen" | "now" | "success" | "danger" | "action" | "onAction" | "onNavy" | "onNavyQuiet" | "navy" | "nowOnLight";

export interface TextProps extends RNTextProps {
  variant?: keyof TypeScale;
  tabular?: boolean;
  tone?: Tone;
}

/**
 * Text with a type role. Dynamic Type stays on; only display figures are capped.
 * - `tabular` text is figures: the set's figure faces with tabular numbers, in every script.
 * - Display-face roles (display, title) take the full width of their column and are aligned with
 *   `textAlign`. Shrink-wrapped, Android measured a serif title narrower than it draws and cut its
 *   last word ("You're all set" drew as "You're all"); a box as wide as its parent leaves nothing
 *   to mismeasure. A style passed in can still set `alignSelf`.
 * - A name or a strong line (`rowTitle`, `bodyStrong`) never breaks inside a word: see `WholeWords`.
 */
export function Text(props: TextProps) {
  const theme = useAppTheme();
  // iOS cuts off what a title draws outside its line, so it gets room there (`displayRoom`).
  if (Platform.OS === "ios" && theme.type[props.variant ?? "body"].fontFamily === "display") return <DisplayText {...props} />;
  if (props.variant === "rowTitle" || props.variant === "bodyStrong") return <NameText {...props} />;
  return <RoleText {...props} />;
}

/** A name or a strong line: kept whole where larger text could break a word of it. */
function NameText(props: TextProps) {
  const fontScale = useContext(FontScaleContext);
  const { children, maxFontSizeMultiplier, numberOfLines } = props;
  if (fontScale > 1 && typeof children === "string" && maxFontSizeMultiplier === undefined && numberOfLines !== 1) return <WholeWords {...props} words={children} />;
  return <RoleText {...props} />;
}

const joined = (text: string) => text.replace(/[\s\u2026]/g, "");

/**
 * Whether these lines are the laid out `words`. In a row used again, the last name's lines can
 * arrive after the new name is drawn. A text held to some lines may report only those.
 */
function areLinesOf(lines: readonly { text: string }[], words: string, limited: boolean) {
  const [laid, shown] = [joined(lines.map((line) => line.text).join("")), joined(words)];
  return limited ? laid !== "" && shown.startsWith(laid) : laid === shown;
}

/** The size a name was stepped down to, and the width of the text it was done for. */
interface Fit {
  room: number;
  scale: number;
}
/** The last names stepped down, by words and text size, oldest first. */
const fits = new Map<string, Fit>();
const MOST_FITS = 200;

function rememberFit(key: string, fit: Fit) {
  fits.delete(key);
  fits.set(key, fit);
  if (fits.size > MOST_FITS) fits.delete(fits.keys().next().value!);
}

/**
 * Text that steps down just far enough to keep a long word whole. At the largest sizes a surname can
 * be wider than its row, and the phone breaks it ("Raghunath / an"). Once the phone has laid out a
 * broken word, the text is drawn at the size at which that word fits its line, never under its own
 * size; text that fits is left alone. The size is remembered for the words, the text size and the
 * width, so a row used again, or a list opened again, draws the name right at once; where the text
 * turns out to have another width it is fitted afresh.
 */
function WholeWords({ onLayout, onTextLayout, words, ...rest }: TextProps & { words: string }) {
  const fontScale = useContext(FontScaleContext);
  const [fit, setFit] = useState<{ scale: number; words: string } | null>(null);
  const [room, setRoom] = useState<number | null>(null);
  const key = `${fontScale}|${words}`;
  const own = fit?.words === words ? fit.scale : null;
  const known = fits.get(key);
  const remembered = known && (room === null || Math.abs(known.room - room) <= 1) ? known.scale : fontScale;
  const scale = own ?? remembered;
  useEffect(() => {
    if (own !== null && room !== null) rememberFit(key, { room, scale: own });
  }, [key, own, room]);
  return (
    <RoleText
      {...rest}
      maxFontSizeMultiplier={scale < fontScale ? scale : undefined}
      onLayout={(event) => {
        onLayout?.(event);
        setRoom(Math.round(event.nativeEvent.layout.width));
      }}
      onTextLayout={(event) => {
        onTextLayout?.(event);
        const { lines } = event.nativeEvent;
        if (!areLinesOf(lines, words, Boolean(rest.numberOfLines))) return;
        const shrink = wholeWordShrink(lines);
        if (shrink < 1 && scale > 1) setFit({ scale: Math.max(1, scale * shrink), words });
      }}
    />
  );
}

/** The tighter lines for text that only ever takes one line: a lead at 17/21, body at 15/19. */
const ONE_LINE = { body: 19, lead: 21 } as const;

/**
 * The line height for a lead (17) or body (15) text held to one line, in a bar or beside something.
 * In an Indic script it keeps the role's own taller line, so the marks above and below are not cut.
 */
export function useOneLine(kind: keyof typeof ONE_LINE) {
  return useAppTheme().font === typeSet.indic ? undefined : { lineHeight: ONE_LINE[kind] };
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
  const font = tabular && hasFigures(role) ? theme.figures[role] : theme.font[role];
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
        },
        role === "display" ? styles.display : null,
        faceStyle(font),
        tabular ? styles.tabular : null,
        style,
      ]}
      {...rest}
    >
      {role === "display" ? forTitleFace(children) : children}
    </RNText>
  );
}

/**
 * What Halant cannot draw as typed, written so that it can. The words stay the same.
 * - The straight apostrophe is a tall upright tick that reads as a gap ("isn ' t"): between letters it
 *   becomes the typographer's apostrophe.
 * - Its joined shapes for ग्ध, न्ध and ब्ध are empty, so "उपलब्ध" (available) read "उपल". A zero-width
 *   joiner has it draw the half letter and the ध instead. No other pair or triple of letters is empty.
 */
export function forTitleFace(children: ReactNode): ReactNode {
  if (typeof children === "string") return children.replace(/(\p{L})'(?=\p{L})/gu, "$1\u2019").replace(/([\u0917\u0928\u092c]\u094d)(?=\u0927)/g, "$1\u200d");
  if (Array.isArray(children)) return children.map((child: ReactNode) => (typeof child === "string" ? forTitleFace(child) : child));
  return children;
}

/**
 * A name or title that may take two lines: `rowTitle` at the lead's line height (17/24), the
 * approved size for a name that wraps. A title held to one line stays `rowTitle`.
 */
export function WrappingTitle({ style, ...rest }: Omit<TextProps, "variant">) {
  const theme = useAppTheme();
  return <Text {...rest} style={[{ lineHeight: theme.type.body.lineHeight }, style]} variant="rowTitle" />;
}

/** A margin or padding from a flattened style, when it is a plain number. */
function edge(style: TextStyle, kind: "margin" | "padding", side: "Bottom" | "Left" | "Right" | "Top") {
  const axis = side === "Left" || side === "Right" ? "Horizontal" : "Vertical";
  const value = style[`${kind}${side}`] ?? style[`${kind}${axis}`] ?? style[kind];
  return typeof value === "number" ? value : 0;
}

/**
 * Display type on iOS: the text box reaches past its line by `displayRoom` (padding) and is pulled
 * back by as much, so tall letters, low marks and wide marks draw inside the box while every line
 * keeps its room and its width. iOS also sets a line shorter than the font's box too high; the title
 * moves `down` to the line's middle, where Android has it. React Native leaves the padding out when
 * it says where a text's baseline is, so the box goes back up by a transform, which layout does not
 * see: words beside a title on its baseline stand level with it.
 */
function DisplayText(props: TextProps) {
  const theme = useAppTheme();
  const fontScale = useContext(FontScaleContext);
  const scale = theme.type[props.variant ?? "body"];
  const own = StyleSheet.flatten(props.style) ?? {};
  const size = { fontSize: own.fontSize ?? scale.fontSize, lineHeight: own.lineHeight ?? scale.lineHeight, scale: textScale(fontScale, props.maxFontSizeMultiplier ?? scale.maxFontSizeMultiplier) };
  if (props.adjustsFontSizeToFit && props.numberOfLines === 1) return <FittedTitle {...props} own={own} size={size} />;
  const { bottom, down, left, right, top } = displayRoom(size.fontSize, size.lineHeight, size.scale);
  const room = {
    marginBottom: edge(own, "margin", "Bottom") - bottom - top - down,
    marginLeft: edge(own, "margin", "Left") - left,
    marginRight: edge(own, "margin", "Right") - right,
    marginTop: edge(own, "margin", "Top") + down,
    paddingBottom: edge(own, "padding", "Bottom") + bottom,
    paddingLeft: edge(own, "padding", "Left") + left,
    paddingRight: edge(own, "padding", "Right") + right,
    paddingTop: edge(own, "padding", "Top") + top,
    transform: [{ translateY: -top }, ...(Array.isArray(own.transform) ? own.transform : [])],
  };
  return <RoleText {...props} style={[props.style, room]} />;
}

/** Height a shrinking title is offered beyond what it needs, each side: offered a hair too little, iOS shrinks it for that alone. */
const SPARE = 4;

/** What a style says about the letters; the rest of it places the text's box. */
const LETTERS = /^(color|font|letterSpacing|text|writingDirection)/;

/**
 * A title on iOS that shrinks to fit its one line. The phone shrinks the letters and keeps the line height it was
 * told, setting them from the line's foot up, and how far they shrank is known only a frame later. So
 * it is told none: the text is then as tall as the letters really drawn, and a holder as tall as the
 * title's line keeps it in the middle, at any size, in the one layout pass.
 */
function FittedTitle({ own, size: { fontSize, lineHeight, scale }, style: _style, ...rest }: TextProps & { own: TextStyle; size: { fontSize: number; lineHeight: number; scale: number } }) {
  const { ascent, descent } = heightsOf("display");
  const natural = (ascent + descent) * fontSize;
  // The font's own line leaves nothing to centre; only the marks past it need room.
  const { bottom, left, right, top } = displayRoom(fontSize, natural, scale);
  // It reaches past its holder by the same on both sides, so it stays in the middle.
  const past = (Math.max(0, natural - lineHeight) / 2) * scale + SPARE;
  const entries = Object.entries(own);
  const letters = Object.fromEntries(entries.filter(([name]) => LETTERS.test(name)));
  const box = Object.fromEntries(entries.filter(([name]) => name !== "lineHeight" && !LETTERS.test(name)));
  return (
    <View style={[styles.fitted, { minHeight: lineHeight * scale + edge(own, "padding", "Top") + edge(own, "padding", "Bottom") }, box]}>
      <RoleText
        {...rest}
        style={[
          letters,
          {
            lineHeight: undefined,
            marginBottom: -past - top - bottom,
            marginLeft: -left,
            marginRight: -right,
            marginTop: -past,
            paddingBottom: bottom,
            paddingLeft: left,
            paddingRight: right,
            paddingTop: top,
            transform: [{ translateY: -top }],
          },
        ]}
      />
    </View>
  );
}

export interface SurfaceProps extends ViewProps {
  /**
   * card: the resting card. hero: the screen's answer block. inset: a note sunk in a card.
   * panel: the navy panel (words in `onNavy`, buttons with `onPanel`). sheet: a sheet's body, its
   * top corners round.
   */
  variant?: "card" | "hero" | "inset" | "panel" | "sheet";
}

/**
 * A card and the hero block are white on paper, held by the `rest` shadow and its 1 pt edge; an
 * inset is a flat pale-blue note inside a card. The navy panel is flat too. A sheet is the page's
 * own paper by day and lifted navy at night, floating over what it covers.
 */
export function Surface({ style, variant = "card", ...rest }: SurfaceProps) {
  const theme = useAppTheme();
  const look = {
    card: { backgroundColor: theme.color.raised, borderRadius: theme.radius.card, boxShadow: theme.elevation.rest, padding: space.lg },
    hero: { backgroundColor: theme.color.raised, borderRadius: theme.radius.card, boxShadow: theme.elevation.rest, padding: space.xl - 4 },
    inset: { backgroundColor: theme.color.fill, borderRadius: theme.radius.inner, padding: space.md },
    panel: { backgroundColor: theme.color.panel, borderRadius: theme.radius.card, padding: space.lg + 2 },
    sheet: {
      backgroundColor: theme.scheme === "dark" ? theme.color.raised : theme.color.paper,
      borderTopLeftRadius: theme.radius.card,
      borderTopRightRadius: theme.radius.card,
      boxShadow: theme.elevation.float,
      paddingHorizontal: theme.frame,
      paddingTop: space.xl,
    },
  }[variant];
  return <View style={[look, style]} {...rest} />;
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
 * A disabled one takes no touches and is drawn as it is given: what it holds draws its own disabled
 * look, in colours that still read (`Button`, `RoundButton`). Fading the whole of it to half took its
 * words under 4.5:1 ("Coming soon").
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
      opacity: withTiming(reduced && down ? 0.7 : 1, timing),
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
  /**
   * For a label with a long word: the room from the screen's edge to the button, one side, in
   * points. The label then grows with the phone's text only until its longest word fills the
   * button, so it never breaks inside a word.
   */
  labelInset?: number;
  /** On a navy panel: the main action is the light pill, any other a raised navy one, day and night. */
  onPanel?: boolean;
  variant?: "primary" | "secondary" | "danger";
}

/** A button's fill, outline and words. Disabled, whatever it was: no ground of its own, a thin outline, its words quiet but readable. */
function buttonLook(color: AppTheme["color"], variant: NonNullable<ButtonProps["variant"]>, onPanel: boolean, off: boolean): { edge: string; fill: string; words: Tone } {
  if (off) return onPanel ? { edge: color.onNavyLine, fill: "transparent", words: "onNavyQuiet" } : { edge: color.line, fill: "transparent", words: "quiet" };
  if (variant === "danger") return { edge: color.danger, fill: color.danger, words: "onAction" };
  if (onPanel) return variant === "primary" ? { edge: color.light, fill: color.light, words: "navy" } : { edge: color.panelRaised, fill: color.panelRaised, words: "onNavy" };
  return variant === "primary" ? { edge: color.action, fill: color.action, words: "onAction" } : { edge: color.line, fill: color.raised, words: "link" };
}

/**
 * The most a button's corners round: half its one-line height, so a one-line button is a pill and
 * a label that wraps at a large text size makes a rounded rectangle, not a blob that cuts its words.
 */
export const BUTTON_MAX_RADIUS = 24;

/** A button's side padding, and at large text, where the label takes most of it. */
const BUTTON_PAD = { large: space.sm, regular: space.lg + 4 };
/** What an icon or the spinner takes beside the label, with its gap. */
const BUTTON_MARK = 20 + space.sm;

/**
 * Pill buttons in pairs: filled primary, white secondary with an outline, red for destruction. A
 * busy one keeps its colours: its spinner says why it does not answer. A disabled one's words are in
 * the regular weight: on a card at night its colours alone are too close to an enabled one's.
 */
export function Button({ busy, disabled, icon, label, labelInset, onPanel = false, variant = "primary", ...rest }: ButtonProps) {
  const theme = useAppTheme();
  // At large text the label takes most of the side padding, so a long word fits on its line
  // ("Take headcount" at AX5 broke as "headcoun / t").
  const large = useLargeText();
  const { width } = useWindowDimensions();
  const padding = large ? BUTTON_PAD.large : BUTTON_PAD.regular;
  const room = width - ((labelInset ?? 0) + padding + 1) * 2 - (busy || icon ? BUTTON_MARK : 0);
  const labelCap = labelInset === undefined ? undefined : wholeWordScale(label, room, theme.type.bodyStrong.fontSize);
  const off = Boolean(disabled) && !busy;
  const look = buttonLook(theme.color, variant, onPanel, off);
  return (
    <PressableScale
      accessibilityLabel={rest.accessibilityLabel ?? label}
      accessibilityRole="button"
      accessibilityState={{ busy: Boolean(busy), disabled: Boolean(disabled || busy) }}
      disabled={disabled || busy}
      style={{
        alignItems: "center",
        backgroundColor: look.fill,
        borderColor: look.edge,
        borderRadius: Math.min(theme.radius.pill, BUTTON_MAX_RADIUS),
        borderWidth: 1,
        flexDirection: "row",
        gap: space.sm,
        justifyContent: "center",
        minHeight: Math.max(48, theme.minTarget),
        paddingHorizontal: padding,
        paddingVertical: space.sm,
      }}
      {...rest}
    >
      {busy ? <ActivityIndicator color={theme.color[look.words]} /> : icon}
      <Text maxFontSizeMultiplier={labelCap} style={[styles.buttonLabel, off ? face(theme, "regular") : null]} variant="bodyStrong" tone={look.words}>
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
 * Status by shape and ink, not a pill: a small mark and the state's word in its own ink, with no
 * fill behind it, so a list of states stays quiet and the names and amounts keep the eye. done: a
 * filled green disc with a tick. attention and danger: a filled disc with "!" (orange, red).
 * neutral: a dashed ring. live: the orange dot and the word in the "now" ink.
 */
export function StatusPill({ kind, label }: StatusPillProps) {
  const theme = useAppTheme();
  const look = {
    attention: { fg: "now" as const, fill: theme.color.nowMark, mark: "!" },
    danger: { fg: "danger" as const, fill: theme.color.danger, mark: "!" },
    good: { fg: "success" as const, fill: theme.color.success, mark: "tick" },
    live: { fg: "now" as const, fill: theme.color.nowMark, mark: "dot" },
    neutral: { fg: "quiet" as const, fill: "transparent", mark: "ring" },
  }[kind];
  const strong = kind === "danger" || kind === "attention" || kind === "live";
  return (
    <View accessible accessibilityLabel={label} style={styles.status}>
      {look.mark === "dot" ? (
        <View style={[styles.statusDot, { backgroundColor: look.fill }]} />
      ) : look.mark === "ring" ? (
        <View style={[styles.statusMark, { borderColor: theme.color.pending, borderStyle: "dashed", borderWidth: 1.5 }]} />
      ) : (
        <View style={[styles.statusMark, { backgroundColor: look.fill }]}>
          {look.mark === "tick" ? (
            // A drawn tick (two borders of a turned box), so this file needs no Icon: icon.tsx reads the theme from here.
            <View style={[styles.statusTick, { borderColor: theme.color.raised }]} />
          ) : (
            <RNText allowFontScaling={false} style={[styles.statusBang, { color: kind === "attention" ? theme.color.onNowMark : theme.color.raised }]}>
              !
            </RNText>
          )}
        </View>
      )}
      <Text style={[styles.statusText, strong ? face(theme, "semibold") : null]} variant="label" tone={look.fg}>
        {label}
      </Text>
    </View>
  );
}

/** A note about the screen: the plain fill, or a soft ground in the colour of its kind. */
export function Banner({ children, tone = "neutral" }: { children: ReactNode; tone?: StatusKind }) {
  const theme = useAppTheme();
  const background =
    tone === "attention"
      ? theme.color.warningSoft
      : tone === "good"
        ? theme.color.successSoft
        : tone === "danger"
          ? theme.color.dangerSoft
          : theme.color.fill;
  return (
    <View
      accessibilityRole="summary"
      style={{
        backgroundColor: background,
        borderRadius: theme.radius.inner,
        gap: space.xs,
        padding: space.md + 2,
      }}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  status: { alignItems: "center", alignSelf: "flex-start", flexDirection: "row", flexShrink: 0, gap: 6, maxWidth: "100%", minHeight: 20 },
  statusBang: { fontSize: 11, fontWeight: "800", lineHeight: 14, textAlign: "center" },
  statusDot: { borderRadius: 4, height: 8, width: 8 },
  statusMark: { alignItems: "center", borderRadius: 8, height: 16, justifyContent: "center", width: 16 },
  statusTick: { borderBottomWidth: 1.8, borderRightWidth: 1.8, height: 7, marginTop: -2, transform: [{ rotate: "45deg" }], width: 4 },
  statusText: { flexShrink: 1 },
  // A label that wraps (large text) stays inside the button and centred under itself.
  buttonLabel: { flexShrink: 1, textAlign: "center" },
  // React Native hides what a text draws outside its box, and Android's own text view cuts the sides
  // even inside the padding, so a title shows it: the ring of "Å", the last mark of "यात्राएँ".
  display: { alignSelf: "stretch", overflow: "visible" },
  fitted: { alignSelf: "stretch", justifyContent: "center" },
  // The root and the touch area stand where the Pressable stood: the root takes outerStyle and the
  // touch area fills it. Only then: React Native lays out with Yoga's legacy errata
  // (StretchFlexBasis), under which a growing child of a content-sized column in a scroll view
  // takes the scroll's whole remaining height, so an unsized press area (a pill in a card) grew
  // its card by screens.
  pressArea: { flexGrow: 1 },
  pressRoot: {},
  tabular: { fontVariant: ["tabular-nums"] },
});
