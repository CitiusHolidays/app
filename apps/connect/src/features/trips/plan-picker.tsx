import { haptic, motion, PressableScale, space, Text, useAppTheme, useReducedMotion } from '@citius/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type LayoutRectangle, ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { useLargeText } from '@/lib/large-text';

import type { PlanChoice, PlanPicker as Shape } from './plan-groups';

/** The picker stays on screen over the plan, so its words grow less than the plan's. */
const MOST_GROWTH = 1.9;
const TRACK_PAD = 4;
const LABEL_PAD = 8;

interface PlanPickerProps {
  choices: readonly PlanChoice[];
  onChoose: (id: string) => void;
  shape: Shape;
  value: string;
}

/**
 * Whose day plan is on screen: one button per plan, named by the groups that follow it. Up to four
 * share a row and more take rows of four. When the names do not fit their buttons (a long name,
 * large text) it is one line that slides sideways, so a name is never cut.
 */
export function PlanPicker(props: PlanPickerProps) {
  const large = useLargeText();
  const [width, setWidth] = useState(0);
  const [widest, setWidest] = useState(0);
  const cell = width > 0 ? (width - TRACK_PAD * 2) / props.shape.perRow : 0;
  const slides = large || (cell > 0 && widest > cell - LABEL_PAD * 2);
  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {/* Every name on one line, unseen: the widest decides whether the buttons can share the width. */}
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        onLayout={(event) => setWidest(Math.ceil(event.nativeEvent.layout.width))}
        pointerEvents="none"
        style={styles.measure}
        testID="plan-picker-measure"
      >
        {props.choices.map((choice) => (
          <Text key={choice.id} maxFontSizeMultiplier={MOST_GROWTH} numberOfLines={1} variant="rowTitle">
            {choice.label}
          </Text>
        ))}
      </View>
      {slides ? <Sliding {...props} /> : <Grid {...props} cell={cell} />}
    </View>
  );
}

function Choice({ choice, on, onPress }: { choice: PlanChoice; on: boolean; onPress: () => void }) {
  return (
    <PressableScale
      accessibilityLabel={choice.spoken}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      onPress={() => {
        if (on) return;
        haptic('selection');
        onPress();
      }}
      style={styles.button}
    >
      <Text maxFontSizeMultiplier={MOST_GROWTH} numberOfLines={1} tone={on ? 'chosen' : 'quiet'} variant="rowTitle">
        {choice.label}
      </Text>
    </PressableScale>
  );
}

function Grid({ cell, choices, onChoose, shape, value }: PlanPickerProps & { cell: number }) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const index = Math.max(0, choices.findIndex((choice) => choice.id === value));
  const column = useSharedValue(index % shape.perRow);
  const row = useSharedValue(Math.floor(index / shape.perRow));
  useEffect(() => {
    const go = (to: number) => (reduced ? to : withSpring(to, motion.spring.thumb));
    column.set(go(index % shape.perRow));
    row.set(go(Math.floor(index / shape.perRow)));
  }, [column, index, reduced, row, shape.perRow]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: column.get() * cell }, { translateY: row.get() * BUTTON }] }));
  const { card, pill } = theme.radius;
  const borderRadius = shape.rows > 1 ? card : pill;
  return (
    <View
      accessibilityLabel="Whose plan"
      accessibilityRole="tablist"
      style={[styles.grid, { backgroundColor: theme.color.segmentTrack, borderRadius }]}
    >
      {cell > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.thumb, { backgroundColor: theme.color.segmentThumb, borderRadius: theme.radius.pill, boxShadow: theme.elevation.touch, width: cell }, slide]}
        />
      ) : null}
      {choices.map((choice) => (
        <View key={choice.id} style={{ width: cell > 0 ? cell : `${100 / shape.perRow}%` }}>
          <Choice choice={choice} on={choice.id === value} onPress={() => onChoose(choice.id)} />
        </View>
      ))}
    </View>
  );
}

function Sliding({ choices, onChoose, value }: PlanPickerProps) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const scroll = useRef<ScrollViewInstance>(null);
  const places = useRef(new Map<string, LayoutRectangle>()).current;
  const [width, setWidth] = useState(0);
  // The chosen name stays in view, also in the copy that waits at the top of the screen.
  const show = useCallback(
    (id: string, animated: boolean) => {
      const place = places.get(id);
      if (place && width > 0) scroll.current?.scrollTo({ animated, x: Math.max(0, place.x - (width - place.width) / 2) });
    },
    [places, width]
  );
  useEffect(() => show(value, !reduced), [reduced, show, value]);
  // A handful of plans, all of them reachable at once.
  const buttons = choices.map((choice) => {
    const on = choice.id === value;
    return (
      <View
        key={choice.id}
        onLayout={(event) => {
          places.set(choice.id, event.nativeEvent.layout);
          if (on) show(choice.id, false);
        }}
        style={[styles.slot, { borderRadius: theme.radius.pill }, on ? { backgroundColor: theme.color.segmentThumb, boxShadow: theme.elevation.touch } : null]}
      >
        <Choice choice={choice} on={on} onPress={() => onChoose(choice.id)} />
      </View>
    );
  });
  return (
    <ScrollView
      accessibilityLabel="Whose plan"
      accessibilityRole="tablist"
      contentContainerStyle={{ gap: space.xs, paddingHorizontal: theme.frame, paddingVertical: TRACK_PAD }}
      horizontal
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      ref={scroll}
      // iPhone scrolls the page to its top on a tap on the clock only while one scroll view asks for it.
      scrollsToTop={false}
      showsHorizontalScrollIndicator={false}
      style={{ backgroundColor: theme.color.segmentTrack, marginHorizontal: -theme.frame }}
      testID="plan-picker-slides"
    >
      {buttons}
    </ScrollView>
  );
}

const BUTTON = 44;

const styles = StyleSheet.create({
  button: { alignItems: 'center', justifyContent: 'center', minHeight: BUTTON, paddingVertical: space.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', padding: TRACK_PAD },
  measure: { alignItems: 'flex-start', left: 0, opacity: 0, position: 'absolute', top: 0 },
  slot: { paddingHorizontal: space.xl - 4 },
  thumb: { height: BUTTON, left: TRACK_PAD, position: 'absolute', top: TRACK_PAD },
});
