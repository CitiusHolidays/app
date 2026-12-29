import { haptic, motion, PressableScale, space, Text, useAppTheme, useReducedMotion } from '@citius/ui';
import { type ComponentRef, memo, type ReactNode, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import type { CoachGroup } from './coach-groups';
import { groupWords } from './count-words';
import { PER_ROW, pickerGrid } from './headcount-layout';
import { CountPlaceholder } from './headcount-skeleton';
import { Measured } from './measured';

const ROW = 50;
const EDGE = 4;
/** The picker stays on screen with the names, so past this it grows no more. */
const MOST_GROWTH = 2.4;

interface PickerProps {
  complete: boolean;
  /** The chosen group's value. */
  current: string;
  groups: readonly CoachGroup[];
  /** Today's count is not read yet: no number is shown, never a false one. */
  loading?: boolean;
  onChoose: (value: string) => void;
}

/** One coach: its name, and how many are still to mark. */
function Choice({ complete, group, loading, onChoose, selected, small }: { complete: boolean; group: CoachGroup; loading: boolean; onChoose: (value: string) => void; selected: boolean; small: boolean }) {
  const words = groupWords(group, complete);
  return (
    <PressableScale
      accessibilityLabel={loading ? group.label : `${group.label}, ${words}`}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={() => {
        if (selected) return;
        haptic('selection');
        onChoose(group.value);
      }}
      style={styles.choice}
    >
      <Text maxFontSizeMultiplier={MOST_GROWTH} numberOfLines={1} tabular tone={selected ? 'chosen' : 'ink'} variant="rowTitle">
        {group.label}
      </Text>
      {loading ? (
        <CountPlaceholder />
      ) : (
        <Text maxFontSizeMultiplier={MOST_GROWTH} numberOfLines={1} tabular tone={selected ? 'chosen' : 'quiet'} variant={small ? 'meta' : 'secondary'}>
          {words}
        </Text>
      )}
    </PressableScale>
  );
}

/**
 * Every coach with how many are still to mark, in rows of up to four with a thumb under the chosen
 * one. When a name does not fit its part (large text, long names) the choices keep their own width
 * and slide sideways instead, so no name is cut.
 */
export const CoachPicker = memo(function CoachPicker({ complete, current, groups, loading = false, onChoose }: PickerProps) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const [track, setTrack] = useState(0);
  const [widest, setWidest] = useState(0);
  /** A choice grows with its words at large text, and the thumb with it. All are one height: one line each. */
  const [tall, setTall] = useState(ROW);
  const index = Math.max(0, groups.findIndex((group) => group.value === current));
  const small = groups.length >= PER_ROW;
  const grid = pickerGrid(groups.length, track - EDGE * 2, widest);
  const column = useSharedValue(index % PER_ROW);
  const row = useSharedValue(Math.floor(index / PER_ROW));
  useEffect(() => {
    const slide = (to: number) => (reduced ? to : withSpring(to, motion.spring.thumb));
    column.set(slide(index % PER_ROW));
    row.set(slide(Math.floor(index / PER_ROW)));
  }, [column, index, reduced, row]);
  const part = grid?.part ?? 0;
  const place = useAnimatedStyle(() => ({ transform: [{ translateX: column.get() * part }, { translateY: row.get() * tall }] }));
  const choices = groups.map((group) => ({ group, selected: group.value === current }));
  return (
    <View accessibilityLabel="Coach" accessibilityRole="radiogroup" onLayout={(event) => setTrack(event.nativeEvent.layout.width)}>
      <Measured onWidth={setWidest} testID="picker-width">
        {groups.map((group) => (
          <View key={group.value} style={styles.measured}>
            <Text maxFontSizeMultiplier={MOST_GROWTH} tabular variant="rowTitle">
              {group.label}
            </Text>
            {/* The most it can say, so a mark never changes how the picker is laid out. */}
            <Text maxFontSizeMultiplier={MOST_GROWTH} tabular variant={small ? 'meta' : 'secondary'}>
              {group.total === 0 ? groupWords(group, complete) : `${group.total} to mark`}
            </Text>
          </View>
        ))}
      </Measured>
      {grid ? (
        <View style={[styles.grid, { backgroundColor: theme.color.segmentTrack, borderRadius: ROW / 2 + EDGE }]}>
          {part > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[styles.thumb, { backgroundColor: theme.color.segmentThumb, borderRadius: ROW / 2, boxShadow: theme.elevation.touch, height: tall, width: part }, place]}
              testID="picker-thumb"
            />
          ) : null}
          {choices.map(({ group, selected }) => (
            <View key={group.value} onLayout={(event) => setTall(Math.max(ROW, event.nativeEvent.layout.height))} style={{ width: `${100 / grid.across}%` }}>
              <Choice complete={complete} group={group} loading={loading} onChoose={onChoose} selected={selected} small={small} />
            </View>
          ))}
        </View>
      ) : (
        <SidewaysChoices
          choices={choices.map(({ group, selected }) => ({
            choice: <Choice complete={complete} group={group} loading={loading} onChoose={onChoose} selected={selected} small={false} />,
            selected,
            value: group.value,
          }))}
          current={current}
        />
      )}
    </View>
  );
});

interface Place {
  width: number;
  x: number;
}

/** Edge to edge, with the chosen coach brought to the middle. */
function SidewaysChoices({ choices, current }: { choices: { choice: ReactNode; selected: boolean; value: string }[]; current: string }) {
  const theme = useAppTheme();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const room = useRef(0);
  const places = useRef(new Map<string, Place>());
  const show = (animated: boolean) => {
    const place = places.current.get(current);
    if (place && room.current > 0) scroller.current?.scrollTo({ animated, x: Math.max(0, place.x + place.width / 2 - room.current / 2), y: 0 });
  };
  const latestShow = useRef(show);
  useEffect(() => {
    latestShow.current = show;
  });
  useEffect(() => latestShow.current(true), [current]);
  const parts = choices.map(({ choice, selected, value }) => (
      <View
        key={value}
        onLayout={(event) => {
          const { width, x } = event.nativeEvent.layout;
          places.current.set(value, { width, x });
          if (selected) show(false);
        }}
        style={[styles.sideways, { borderRadius: theme.radius.card }, selected ? { backgroundColor: theme.color.segmentThumb, boxShadow: theme.elevation.touch } : null]}
      >
        {choice}
      </View>
    ));
  return (
    <ScrollView
      contentContainerStyle={{ gap: space.xs, paddingHorizontal: theme.frame - space.sm, paddingVertical: space.xs + 2 }}
      horizontal
      onContentSizeChange={() => show(false)}
      onLayout={(event) => {
        room.current = event.nativeEvent.layout.width;
        show(false);
      }}
      ref={scroller}
      // Two views that scroll to the top would leave the iPhone's status bar tap doing nothing.
      scrollsToTop={false}
      showsHorizontalScrollIndicator={false}
      style={{ backgroundColor: theme.color.segmentTrack, marginHorizontal: -theme.frame }}
      testID="picker-sideways"
    >
      {parts}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  choice: { alignItems: 'center', justifyContent: 'center', minHeight: ROW },
  grid: { flexDirection: 'row', flexWrap: 'wrap', padding: EDGE },
  // The room each side of a name in its part.
  measured: { paddingHorizontal: space.xs },
  sideways: { justifyContent: 'center', paddingHorizontal: space.xl, paddingVertical: space.sm },
  thumb: { left: EDGE, position: 'absolute', top: EDGE },
});
