import { type ComponentRef, type ReactNode, type Ref, useEffect, useState } from "react";
import { StyleSheet, TextInput, type TextInputProps, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import { CSS_EASE_OUT, EASE_IN_OUT } from "./entrances";
import { haptic } from "./haptics";
import { Icon, type IconNames } from "./icon";
import { face, PressableScale, type PressableScaleProps, Text, useAppTheme } from "./primitives";
import { motion, space } from "./tokens";

/** A read-only outlined pill: trip facts in a header chip row, roles on the dark profile card. */
export function Tag({ label, tone = "light" }: { label: string; tone?: "light" | "dark" }) {
  const theme = useAppTheme();
  const dark = tone === "dark";
  return (
    <View style={[styles.tag, { borderColor: dark ? theme.color.onDarkMuted : theme.color.border, borderRadius: theme.radius.chip }]}>
      <Text numberOfLines={1} tone={dark ? "onDarkMuted" : "ink"} variant="label">
        {label}
      </Text>
    </View>
  );
}

/** One choice in a group (audience, currency, category, a filter). */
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
          backgroundColor: selected ? theme.color.primary : theme.color.surface,
          borderColor: selected ? theme.color.primary : theme.color.border,
          borderRadius: theme.radius.chip,
          borderWidth: 1,
          justifyContent: "center",
          minHeight: theme.minTarget,
          minWidth: theme.minTarget,
          paddingHorizontal: space.lg,
          transitionDuration: motion.colorChange,
          transitionProperty: ["backgroundColor", "borderColor"],
          transitionTimingFunction: CSS_EASE_OUT,
        }}
      >
        <Text variant="label" tone={selected ? "onPrimary" : "ink"}>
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

/**
 * A segmented control: a track with a lifted thumb under the chosen option. The thumb slides to a
 * new choice (220 ms ease-in-out, like iOS's own control) as one absolute view with no children,
 * so nothing else re-lays-out; the content below swaps at once. Reduced motion: it jumps.
 *
 * The tap sets the thumb's shared value before it tells the screen, so the slide starts on the UI
 * thread at once and the section swap (a heavy render on Trip) follows behind it. A value the
 * screen sets itself moves the thumb too.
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
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  const segment = trackWidth > 0 ? (trackWidth - 8) / options.length : 0;
  const thumb = useSharedValue(index);
  useEffect(() => {
    thumb.set(index);
  }, [index, thumb]);
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateX: withTiming(thumb.get() * segment, { duration: reduced ? 0 : 220, easing: EASE_IN_OUT }) }],
  }));
  return (
    <View
      accessibilityLabel={label}
      accessibilityRole="tablist"
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
      style={[styles.track, { backgroundColor: theme.color.track, borderRadius: theme.radius.chip }]}
    >
      {segment > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              backgroundColor: theme.color.surface,
              borderRadius: theme.radius.chip,
              // The selected tab lifts off the track, on iOS and Android alike: 1pt down, a 6px blur.
              // React Native draws the blur at half its radius on iOS, so it shows there as 3pt.
              boxShadow: `0 1px 6px ${theme.color.lift}`,
              bottom: 4,
              left: 4,
              position: "absolute",
              top: 4,
              width: segment,
            },
            slide,
          ]}
          testID="segmented-thumb"
        />
      ) : null}
      {options.map((option, optionIndex) => {
        const selected = option.value === value;
        return (
          <PressableScale
            accessibilityLabel={option.label}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            key={option.value}
            outerStyle={styles.segmentOuter}
            onPress={() => {
              if (selected) return;
              thumb.set(optionIndex);
              haptic("selection");
              onChange(option.value);
            }}
            style={[styles.segment, { borderRadius: theme.radius.chip }]}
          >
            <Text tone={selected ? "ink" : "muted"} variant="label">
              {option.label}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

/**
 * A labelled field. `icon` sits inside the field on the left; `trailing` (a small control, such as
 * a show-password toggle) sits on the right. The border turns Citius blue while the field has focus.
 */
export function TextField({
  hint,
  icon,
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
  label: string;
  ref?: Ref<ComponentRef<typeof TextInput>>;
  trailing?: ReactNode;
}) {
  const theme = useAppTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.fieldStack}>
      <Text variant="label">{label}</Text>
      <Animated.View
        style={{
          alignItems: rest.multiline ? "flex-start" : "center",
          backgroundColor: theme.color.surface,
          borderColor: focused ? theme.color.accent : theme.color.controlBorder,
          borderRadius: theme.radius.control,
          borderWidth: 1,
          flexDirection: "row",
          minHeight: theme.density.field,
          paddingLeft: icon ? space.md : 0,
          paddingRight: trailing ? space.xs : 0,
          transitionDuration: motion.stateChange,
          transitionProperty: "borderColor",
        }}
      >
        {icon ? <Icon color={focused ? theme.color.accent : theme.color.muted} ios={icon.ios} md={icon.md} size={18} /> : null}
        <TextInput
          ref={ref}
          accessibilityHint={hint}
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
          placeholderTextColor={theme.color.muted}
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
        <Text variant="secondary" tone="muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export interface RoundButtonProps extends Omit<PressableScaleProps, "children" | "style"> {
  /** Frosted, for a button over a photo; otherwise it sits on the card fill with a hairline. */
  glass?: boolean;
  icon: IconNames;
  iconSize?: number;
  /** The glyph's colour on paper (glass glyphs are always light). */
  tint?: "ink" | "primary";
}

/** A round icon button the size of the theme's touch target: Call, Back, Close. */
export function RoundButton({ glass, icon, iconSize = 18, tint = "ink", ...rest }: RoundButtonProps) {
  const theme = useAppTheme();
  const size = theme.minTarget;
  return (
    <PressableScale
      accessibilityRole="button"
      style={{
        alignItems: "center",
        backgroundColor: glass ? theme.color.glass : theme.color.surface,
        borderColor: glass ? theme.color.glassEdge : theme.color.border,
        borderRadius: size / 2,
        borderWidth: 1,
        height: size,
        justifyContent: "center",
        width: size,
      }}
      {...rest}
    >
      <Icon color={glass ? theme.color.onGlass : theme.color[tint]} ios={icon.ios} md={icon.md} size={iconSize} />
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
        { backgroundColor: theme.color.surface, borderColor: theme.color.border, borderRadius: theme.radius.chip, minHeight: theme.minTarget },
      ]}
    >
      <Icon ios={icon.ios} md={icon.md} size={15} />
      <Text variant="label">{label}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  actionPill: { alignItems: "center", borderWidth: 1, flexDirection: "row", gap: 6, paddingHorizontal: space.md },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  fieldStack: { gap: space.xs + 2 },
  segment: { alignItems: "center", flex: 1, justifyContent: "center", minHeight: 40 },
  segmentOuter: { flex: 1 },
  tag: { alignItems: "center", borderWidth: 1, flexDirection: "row", flexShrink: 0, minHeight: 30, paddingHorizontal: 12 },
  track: { flexDirection: "row", padding: 4 },
});
