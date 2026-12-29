import { type ComponentRef, type ReactNode, type Ref, useEffect, useRef, useState } from "react";
import { ActivityIndicator, type AccessibilityActionEvent, StyleSheet, TextInput, type TextInputProps, View } from "react-native";
import { GestureDetector, GestureHandlerRootView, useLongPressGesture } from "react-native-gesture-handler";
import Animated, { Easing, Extrapolation, interpolate, ReduceMotion, type SharedValue, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { CSS_EASE_OUT, EASE_OUT } from "./entrances";
import { haptic } from "./haptics";
import { Icon, type IconNames } from "./icon";
import { BUTTON_MAX_RADIUS, Button, face, PressableScale, type PressableScaleProps, Text, useAppTheme } from "./primitives";
import { useReducedMotion } from "./reduced-motion";
import { useLargeText } from "./text-size";
import { type AppTheme, motion, space } from "./tokens";

/**
 * A read-only pill: trip facts in a header chip row (the pale fill), roles on navy (an outline). A
 * long value ("You: Asha Testguest" at a large text size) wraps inside the pill rather than losing
 * its end, so the pill never runs wider than its row. At large text its corners come in, so a
 * second line is never cut by the pill's curve ("Tour / Manager" lost the corner of its T).
 */
export function Tag({ label, tone = "light" }: { label: string; tone?: "light" | "dark" }) {
  const theme = useAppTheme();
  const dark = tone === "dark";
  const large = useLargeText();
  return (
    <View
      style={[
        styles.tag,
        { backgroundColor: dark ? undefined : theme.color.fill, borderColor: dark ? theme.color.onNavyLine : theme.color.fill, borderRadius: large ? theme.radius.inner : theme.radius.pill },
      ]}
    >
      <Text tone={dark ? "onNavy" : "ink"} variant="label">
        {label}
      </Text>
    </View>
  );
}

/**
 * One choice in a group (audience, currency, category, a filter). Chosen, it takes the pale fill and
 * the chosen ink. A label too long for the screen wraps inside the chip, which then grows into a
 * rounded rectangle with room above and below its words, as a button does.
 */
export function Chip({ label, onPress, selected }: { label: string; onPress: () => void; selected: boolean }) {
  const theme = useAppTheme();
  return (
    <PressableScale
      accessibilityLabel={label}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      hitSlop={4}
      onPress={() => {
        haptic("selection");
        onPress();
      }}
    >
      {/* The fill lives on an inner view: PressableScale owns the outer transition (the press scale),
          so the colour change gets its own quick fade here (`colorChange`, ease-out) instead of snapping. */}
      <Animated.View
        style={{
          alignItems: "center",
          backgroundColor: selected ? theme.color.fill : theme.color.raised,
          borderColor: selected ? theme.color.fill : theme.color.line,
          borderRadius: Math.min(theme.radius.pill, BUTTON_MAX_RADIUS),
          borderWidth: 1,
          justifyContent: "center",
          minHeight: theme.minTarget,
          minWidth: theme.minTarget,
          paddingHorizontal: space.lg,
          paddingVertical: space.sm,
          transitionDuration: motion.colorChange,
          transitionProperty: ["backgroundColor", "borderColor"],
          transitionTimingFunction: CSS_EASE_OUT,
        }}
      >
        <Text style={styles.chipLabel} variant="label" tone={selected ? "chosen" : "ink"}>
          {label}
        </Text>
      </Animated.View>
    </PressableScale>
  );
}

/**
 * A radio group of chips. With `showLabel` the group's name sits above it like a field label
 * (hidden from screen readers, which already hear it as the group's name).
 */
export function ChipRow({ children, label, showLabel }: { children: ReactNode; label: string; showLabel?: boolean }) {
  const row = (
    <View accessibilityLabel={label} accessibilityRole="radiogroup" style={styles.chipRow}>
      {children}
    </View>
  );
  if (!showLabel) return row;
  return (
    <View style={styles.fieldStack}>
      <Text accessibilityElementsHidden importantForAccessibility="no" variant="label">
        {label}
      </Text>
      {row}
    </View>
  );
}

/** A segment's own side padding: a label needs this much less than the segment's width to fit. */
const SEGMENT_PAD = space.sm;

/**
 * Where the thumb stands: across the segments, or, stacked, down the options' measured lines. One
 * style for each layout, and neither names a style it does not set: Reanimated never sends an
 * undefined value to the phone, so a shared style's stacked height would stay on the row's thumb.
 */
function useThumbSlide(thumb: SharedValue<number>, segment: number, stacked: boolean, lines: { height: number; y: number }[]) {
  const points = lines.map((_, index) => index);
  const ys = lines.map((line) => line.y);
  const heights = lines.map((line) => line.height);
  // The thumb's value is in segments, so a track measured later needs no animation of its own.
  const across = useAnimatedStyle(() => ({ transform: [{ translateX: thumb.get() * segment }] }));
  const down = useAnimatedStyle(() => {
    if (ys.length < 2) return { height: heights[0] ?? 0, transform: [{ translateY: ys[0] ?? 0 }] };
    return {
      height: interpolate(thumb.get(), points, heights, Extrapolation.CLAMP),
      transform: [{ translateY: interpolate(thumb.get(), points, ys, Extrapolation.CLAMP) }],
    };
  });
  return stacked ? down : across;
}

/**
 * A segmented control: a track with a lifted thumb under the chosen option. The thumb slides to a
 * new choice on a critically damped spring (`spring.thumb`, 220 ms, no bounce) as one absolute
 * view with no children, so nothing else re-lays-out; the content below swaps at once. Reduced
 * motion: it jumps.
 *
 * The tap starts the spring in its own handler, before it tells the screen, so the slide starts on
 * the UI thread on the tap frame and the section swap (a heavy render on Trip) follows behind it
 * (I6, E3). A quick second tap retargets the running spring and keeps its speed, where a timing
 * would restart from rest. A value the screen sets itself moves the thumb too.
 *
 * The labels are measured unseen at the phone's text size. While the widest fits its segment the
 * options sit side by side; once it does not (a large text size, a narrow phone, a long language)
 * they stack, one full-width option to a line, and the thumb slides down instead of across. A
 * label never breaks mid-word ("Schedu/le") or is cut.
 */
export function Segmented<T extends string>({
  label,
  onChange,
  options,
  value,
}: {
  label: string;
  onChange: (value: T) => void;
  options: { label: string; value: T }[];
  value: T;
}) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const [trackWidth, setTrackWidth] = useState(0);
  const [labelWidth, setLabelWidth] = useState<number | null>(null);
  const [rows, setRows] = useState<Record<number, { height: number; y: number }>>({});
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  const segment = trackWidth > 0 ? (trackWidth - 8) / options.length : 0;
  const stacked = segment > 0 && labelWidth !== null && labelWidth > segment - SEGMENT_PAD * 2;
  const thumb = useSharedValue(index);
  // Where the thumb is headed: a press sets it, so the value arriving from the screen after that
  // press finds the spring already on its way and leaves it alone.
  const target = useRef(index);
  const slideTo = (next: number) => {
    target.current = next;
    thumb.set(reduced ? next : withSpring(next, motion.spring.thumb));
  };
  useEffect(() => {
    if (target.current === index) return;
    target.current = index;
    thumb.set(reduced ? index : withSpring(index, motion.spring.thumb));
  }, [index, reduced, thumb]);
  // Stacked, the thumb follows the options' measured lines (a wrapped label makes its line taller).
  const lines = options.map((_, optionIndex) => rows[optionIndex]);
  const measured = lines.every((line) => line !== undefined);
  const slide = useThumbSlide(thumb, segment, stacked, measured ? lines.map((line) => line!) : []);
  return (
    <View
      accessibilityLabel={label}
      accessibilityRole="tablist"
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
      style={[styles.track, stacked ? styles.trackStacked : null, { backgroundColor: theme.color.segmentTrack, borderRadius: stacked ? theme.radius.card : theme.radius.pill }]}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        onLayout={(event) => setLabelWidth(Math.ceil(event.nativeEvent.layout.width))}
        pointerEvents="none"
        style={styles.segmentMeasure}
      >
        {options.map((option) => (
          <Text key={option.value} numberOfLines={1} variant="label">
            {option.label}
          </Text>
        ))}
      </View>
      {segment > 0 && (!stacked || measured) ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              backgroundColor: theme.color.segmentThumb,
              borderRadius: stacked ? theme.radius.card - 4 : theme.radius.pill,
              boxShadow: theme.elevation.touch,
              left: 4,
              position: "absolute",
            },
            stacked ? { right: 4, top: 0 } : { bottom: 4, top: 4, width: segment },
            slide,
          ]}
          // Remounted when the layout flips, so each layout's thumb only ever has its own style.
          key={stacked ? "stacked" : "row"}
          testID="segmented-thumb"
        />
      ) : null}
      {options.map((option, optionIndex) => {
        const selected = option.value === value;
        return (
          <View
            key={option.value}
            onLayout={(event) => {
              const { height, y } = event.nativeEvent.layout;
              setRows((current) => (current[optionIndex]?.height === height && current[optionIndex]?.y === y ? current : { ...current, [optionIndex]: { height, y } }));
            }}
            style={stacked ? null : styles.segmentOuter}
          >
            <PressableScale
              accessibilityLabel={option.label}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              outerStyle={stacked ? null : styles.segmentOuter}
              onPress={() => {
                if (selected) return;
                slideTo(optionIndex);
                haptic("selection");
                onChange(option.value);
              }}
              style={[styles.segment, { borderRadius: theme.radius.pill }]}
            >
              <Text style={styles.segmentLabel} tone={selected ? "chosen" : "quiet"} variant="label">
                {option.label}
              </Text>
            </PressableScale>
          </View>
        );
      })}
    </View>
  );
}

/** What a screen reader says first about a field whose entry was refused. */
const INVALID_HINT = "Invalid entry.";

/**
 * A labelled field. `icon` sits inside the field on the left; `trailing` (a small control, such as
 * a show-password toggle) sits on the right. The outline turns the link colour while the field has
 * focus, and the danger colour while `invalid` (a refused entry, until the person edits it), focused
 * or not; either way it doubles to 2 pt outward, so nothing inside moves.
 */
export function TextField({
  accessibilityHint,
  hint,
  icon,
  invalid = false,
  label,
  onBlur,
  onFocus,
  style,
  ref,
  trailing,
  ...rest
}: TextInputProps & {
  hint?: string;
  icon?: IconNames;
  /** The entry was refused: the border goes danger (I21). The screen clears it on the next edit. */
  invalid?: boolean;
  label: string;
  ref?: Ref<ComponentRef<typeof TextInput>>;
  trailing?: ReactNode;
}) {
  const theme = useAppTheme();
  const [focused, setFocused] = useState(false);
  const outline = invalid ? theme.color.danger : focused ? theme.color.link : null;
  // React Native has no invalid state for assistive tech, so a screen reader hears it first in the
  // hint, ahead of the field's own hints (the label stays the field's name, for Voice Control).
  const spokenHint = [invalid ? INVALID_HINT : undefined, hint, accessibilityHint].filter(Boolean).join(" ") || undefined;
  return (
    <View style={styles.fieldStack}>
      <Text variant="label">{label}</Text>
      <Animated.View
        style={{
          alignItems: rest.multiline ? "flex-start" : "center",
          backgroundColor: theme.color.raised,
          borderColor: outline ?? theme.color.controlBorder,
          borderRadius: theme.radius.inner,
          borderWidth: 1,
          boxShadow: outline ? `0px 0px 0px 1px ${outline}` : undefined,
          flexDirection: "row",
          minHeight: theme.density.field,
          paddingLeft: icon ? space.md : 0,
          paddingRight: trailing ? space.xs : 0,
          transitionDuration: motion.stateChange,
          transitionProperty: "borderColor",
        }}
      >
        {icon ? <Icon color={focused ? theme.color.link : theme.color.quiet} ios={icon.ios} md={icon.md} size={18} /> : null}
        <TextInput
          ref={ref}
          accessibilityHint={spokenHint}
          accessibilityLabel={label}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          // iOS: the keyboard follows the theme, so a dark screen opens a dark keyboard.
          keyboardAppearance={theme.scheme}
          placeholderTextColor={theme.color.quiet}
          style={[
            {
              color: theme.color.ink,
              flex: 1,
              ...face(theme, "regular"),
              fontSize: 17,
              // The field's own edge is the 1pt border around it.
              minHeight: theme.density.field - 2,
              paddingHorizontal: icon ? space.sm + 2 : space.lg,
              paddingVertical: space.sm,
            },
            style,
          ]}
          {...rest}
        />
        {trailing}
      </Animated.View>
      {hint ? (
        <Text variant="secondary" tone="quiet">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export interface RoundButtonProps extends Omit<PressableScaleProps, "children" | "style"> {
  /** Dark, for a button over a photo; otherwise it is white with an outline. */
  glass?: boolean;
  icon: IconNames;
  iconSize?: number;
  /** The glyph's colour on paper (over a photo it is always light). */
  tint?: "ink" | "link";
}

type RoundLook = Pick<RoundButtonProps, "disabled" | "glass" | "tint">;

function roundDisc({ color, minTarget: size }: AppTheme, { disabled, glass }: RoundLook) {
  return {
    alignItems: "center",
    backgroundColor: glass ? color.glass : disabled ? "transparent" : color.raised,
    borderColor: glass ? color.glassEdge : color.line,
    borderRadius: size / 2,
    borderWidth: 1,
    height: size,
    justifyContent: "center",
    width: size,
  } as const;
}

function RoundGlyph({ disabled, glass, icon, iconSize = 18, tint = "link" }: RoundLook & Pick<RoundButtonProps, "icon" | "iconSize">) {
  const theme = useAppTheme();
  const glyph = glass ? (disabled ? "onGlassMuted" : "onGlass") : disabled ? "quiet" : tint === "ink" ? "ink" : "link";
  return <Icon color={theme.color[glyph]} ios={icon.ios} md={icon.md} size={iconSize} />;
}

/** What a `RoundButton` looks like, for a button that changes between two looks: only drawn, it takes no press of its own. */
export function RoundFace({ glass, icon }: Pick<RoundButtonProps, "glass" | "icon">) {
  return (
    <View style={roundDisc(useAppTheme(), { glass })}>
      <RoundGlyph glass={glass} icon={icon} />
    </View>
  );
}

/** A round icon button the size of the theme's touch target: Call, Back, Close. */
export function RoundButton({ disabled, glass, icon, iconSize, tint, ...rest }: RoundButtonProps) {
  const look = { disabled, glass, tint };
  return (
    <PressableScale accessibilityRole="button" disabled={disabled} style={roundDisc(useAppTheme(), look)} {...rest}>
      <RoundGlyph {...look} icon={icon} iconSize={iconSize} />
    </PressableScale>
  );
}

/** A small pill-shaped action with a label, sized for a thumb, for a row's trailing slot. */
export function ActionPill({
  accessibilityLabel,
  icon,
  label,
  onPress,
}: {
  accessibilityLabel?: string;
  icon: IconNames;
  label: string;
  onPress: () => void;
}) {
  const theme = useAppTheme();
  return (
    <PressableScale
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      hitSlop={4}
      onPress={onPress}
      style={[
        styles.actionPill,
        { backgroundColor: theme.color.raised, borderColor: theme.color.line, borderRadius: BUTTON_MAX_RADIUS, minHeight: theme.minTarget },
      ]}
    >
      <Icon color={theme.color.link} ios={icon.ios} md={icon.md} scaleWithText size={17} />
      <Text style={[styles.actionPillLabel, face(theme, "semibold")]} variant="secondary">
        {label}
      </Text>
    </PressableScale>
  );
}


/** How far a finger may wander while holding before the hold lets go (a scroll, not a hold). */
const HOLD_SLOP = 12;
/** The fill's tint over the button: the label's own colour, faint, so it reads in light and dark. */
const HOLD_FILL_OPACITY = 0.22;

export interface HoldButtonProps {
  /** The action's name, for screen readers and for the plain button shown while `hold` is off. */
  label: string;
  /** What the button says while it needs a hold ("Hold to save"); defaults to `label`. */
  holdLabel?: string;
  accessibilityHint?: string;
  busy?: boolean;
  /**
   * Whether the action needs a hold. Off, it is a plain button that acts on a tap: a form that is
   * not complete yet answers at once with what is missing, rather than after a 1.5 s hold.
   */
  hold?: boolean;
  /** Runs once, the moment the hold completes (or at once for a tap or a screen reader). */
  onCommit: () => void;
  testID?: string;
}

/**
 * The hold's fill shows the time held, so it runs under reduced motion too (F8: "Fill stays, it is
 * a progress bar, not travel"): Reanimated's default would end it at once, and the whole button
 * would turn the fill's colour as the finger lands.
 */
const HOLD_FILL = { duration: motion.hold, easing: Easing.linear, reduceMotion: ReduceMotion.Never };
const HOLD_DRAIN = { duration: motion.holdDrain, easing: EASE_OUT, reduceMotion: ReduceMotion.Never };

/**
 * Hold to confirm (F8, E8, board pick 21), for an action worth a moment's commitment. The finger
 * lands and a fill sweeps across the button, linear over `motion.hold` (1.5 s), while the button
 * sits at the press scale (EM3); let go early and the fill drains over 200 ms ease-out. A full hold
 * commits on its last frame, with the finger still down.
 *
 * Haptics: `light` as the finger lands (the hold has begun). The outcome's haptic (`success`) is
 * the caller's, played in `onCommit`, so a commit that turns out to fail can say so instead.
 *
 * A screen reader gets a plain button: its activate action (a double tap) commits at once, since
 * a hold cannot be performed or seen there. Reduced motion keeps the fill (it is progress, not
 * travel) and drops the scale. The fill is a `scaleX` from the left edge, so it never re-lays-out.
 */
export function HoldButton({ accessibilityHint, busy, hold = true, holdLabel, label, onCommit, testID }: HoldButtonProps) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  // As in `Button`: at large text the label takes most of the side padding.
  const large = useLargeText();
  const fill = useSharedValue(0);
  const held = useSharedValue(0);
  const committed = useSharedValue(false);
  const gesture = useLongPressGesture({
    enabled: hold && !busy,
    maxDistance: HOLD_SLOP,
    minDuration: motion.hold,
    onActivate: () => {
      "worklet";
      committed.set(true);
      scheduleOnRN(onCommit);
    },
    onBegin: () => {
      "worklet";
      committed.set(false);
      held.set(withTiming(1, { duration: motion.pressIn, easing: EASE_OUT }));
      fill.set(withTiming(1, HOLD_FILL));
      scheduleOnRN(haptic, "light");
    },
    onFinalize: () => {
      "worklet";
      held.set(withTiming(0, { duration: motion.pressRelease, easing: EASE_OUT }));
      // A completed hold stays full under the spinner; one let go early drains back.
      if (!committed.get()) fill.set(withTiming(0, HOLD_DRAIN));
    },
    testID: testID ? `${testID}-hold` : undefined,
  });
  const press = useAnimatedStyle(() => ({
    transform: [{ scale: reduced ? 1 : 1 - (1 - motion.pressScale) * held.get() }],
  }));
  const sweep = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.get() }] }));
  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === "activate" && !busy) onCommit();
  };

  if (!hold) return <Button busy={busy} label={label} onPress={onCommit} testID={testID} />;
  return (
    <GestureHandlerRootView>
      <GestureDetector gesture={gesture}>
        <Animated.View
          accessible
          accessibilityActions={ACTIVATE}
          accessibilityHint={accessibilityHint}
          accessibilityLabel={label}
          accessibilityRole="button"
          accessibilityState={{ busy: Boolean(busy), disabled: Boolean(busy) }}
          onAccessibilityAction={onAccessibilityAction}
          style={[styles.hold, { backgroundColor: theme.color.action, borderRadius: BUTTON_MAX_RADIUS, minHeight: Math.max(48, theme.minTarget) }, large ? styles.holdLarge : null, press]}
          testID={testID}
        >
          <Animated.View pointerEvents="none" style={[styles.holdFill, { backgroundColor: theme.color.onAction }, sweep]} />
          {busy ? <ActivityIndicator color={theme.color.onAction} /> : null}
          <Text style={styles.holdLabel} tone="onAction" variant="bodyStrong">
            {holdLabel ?? label}
          </Text>
        </Animated.View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

const ACTIVATE = [{ name: "activate" }];

const styles = StyleSheet.create({
  actionPill: { alignItems: "center", borderWidth: 1, flexDirection: "row", gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.xs },
  actionPillLabel: { flexShrink: 1 },
  chipLabel: { textAlign: "center" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  fieldStack: { gap: space.xs + 2 },
  hold: {
    alignItems: "center",
    flexDirection: "row",
    gap: space.sm,
    justifyContent: "center",
    overflow: "hidden",
    paddingHorizontal: space.lg + 4,
    paddingVertical: space.sm,
  },
  holdFill: { bottom: 0, left: 0, opacity: HOLD_FILL_OPACITY, position: "absolute", right: 0, top: 0, transformOrigin: "left" },
  holdLabel: { flexShrink: 1, textAlign: "center" },
  holdLarge: { paddingHorizontal: space.sm },
  segment: { alignItems: "center", flex: 1, justifyContent: "center", minHeight: 40, paddingHorizontal: SEGMENT_PAD, paddingVertical: space.xs },
  segmentLabel: { textAlign: "center" },
  segmentMeasure: { alignItems: "flex-start", left: 0, opacity: 0, position: "absolute", top: 0 },
  segmentOuter: { flex: 1 },
  tag: { alignItems: "center", borderWidth: 1, flexDirection: "row", maxWidth: "100%", minHeight: 30, paddingHorizontal: 12, paddingVertical: 4 },
  track: { flexDirection: "row", padding: 4 },
  trackStacked: { flexDirection: "column" },
});
