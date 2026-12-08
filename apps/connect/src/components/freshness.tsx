import { useToday } from '@citius/core/clock';
import { Banner, EASE_OUT, motion, NOTICE_IN, NOTICE_OUT, StatusPill, Text } from '@citius/ui';
import type { ReactNode } from 'react';
import { type LayoutChangeEvent, StyleSheet } from 'react-native';
import Animated, { LayoutAnimationConfig, type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';

import { useCanReachServer } from '@/features/gate/reach';
import { freshnessLabel } from '@/features/trip-pack/trip-pack';

/** The stamp's room opening (as the notice fades in) and closing (quicker, as it fades out). */
const ROOM_OPEN = { duration: motion.contentInsert, easing: EASE_OUT };
const ROOM_CLOSE = { duration: motion.exit, easing: EASE_OUT };

/**
 * Holds the room to `next` points tall. The first measure (the stamp as the screen opened) and
 * reduced motion take it at once; a later change eases there, so what sits under the stamp slides
 * rather than jumps. `open` takes the screen's gap above the stamp in and out with it, so an empty
 * stamp takes no room at all. Written together on the UI thread, so both land in the same frame.
 */
function resizeRoom(height: SharedValue<number>, open: SharedValue<number>, next: number, reduced: boolean) {
  'worklet';
  const target = Math.round(next);
  const was = height.get();
  const gap = target > 0 ? 1 : 0;
  if (was < 0 || reduced) {
    height.set(target);
    open.set(gap);
    return;
  }
  if (target === was) return;
  const timing = target > was ? ROOM_OPEN : ROOM_CLOSE;
  height.set(withTiming(target, timing));
  open.set(withTiming(gap, timing));
}

/**
 * The stamp's room (F6): its height follows what it holds, so the notice arriving slides the
 * blocks under it down (200 ms, ease-out) and its going closes the gap (150 ms), plain views and
 * a virtualized list's rows alike, with no layout animation on each of them. It is the one box
 * whose size moves, for an occasional event (P4). Until its first measure it sizes itself, so a
 * screen opened offline shows the notice in place on its first frame. Reduced motion: the room
 * changes at once and the notice only fades.
 */
function Room({ children, gap, shown }: { children: ReactNode; gap: number; shown: boolean }) {
  const reduced = useReducedMotion();
  // Below 0: not measured yet, so the box takes its content's own height.
  const height = useSharedValue(shown ? -1 : 0);
  const open = useSharedValue(shown ? 1 : 0);
  const style = useAnimatedStyle(() => {
    const marginTop = -gap * (1 - open.get());
    const held = height.get();
    return held < 0 ? { marginTop } : { height: held, marginTop };
  });
  // Once the room holds a height, what it holds leaves the flow. Laid out inside a box of fixed
  // height that clips, it would be measured no taller than that box (Yoga), so a notice arriving
  // in an empty room would measure 0 and never open it. Out of the flow it keeps its own height.
  const content = useAnimatedStyle(() => (height.get() < 0 ? FLOW : OUT_OF_FLOW));
  const measure = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.height;
    scheduleOnUI(() => {
      'worklet';
      resizeRoom(height, open, next, reduced);
    });
  };
  return (
    <Animated.View style={[styles.room, style]}>
      <Animated.View onLayout={measure} style={content}>
        {children}
      </Animated.View>
    </Animated.View>
  );
}

/** The offline or problem notice, in words: the tour manager must not mistake a saved copy for live data. */
function Notice({ offline, problem, savedAt, today }: { offline: boolean; problem?: string | null; savedAt: number | null; today: number }) {
  return (
    <Animated.View entering={NOTICE_IN} exiting={NOTICE_OUT}>
      <Banner tone="attention">
        {offline ? <Text variant="bodyStrong">Offline. Showing what is saved on this phone.</Text> : null}
        {problem ? <Text variant="secondary">{problem}</Text> : null}
        {savedAt ? (
          <Text variant="meta" tabular tone="warning">
            {freshnessLabel(savedAt, today)}
          </Text>
        ) : null}
      </Banner>
    </Animated.View>
  );
}

/**
 * Online and fresh, a small live pill ("Saved, updated 07:12"). Offline or failing, a notice that
 * says so in words. The notice fades in when signal drops (200 ms) and out when it returns (150
 * ms) while the blocks under it slide to make room (`Room`); opening a screen already offline
 * shows it still. `gap` is the space the screen keeps between its blocks.
 */
export function FreshnessStamp({
  gap,
  part,
  problem,
  savedAt,
}: {
  gap: number;
  /** 'pill': only the fresh state, for a chip row. 'notice': only the offline/problem notice. */
  part?: 'pill' | 'notice';
  problem?: string | null;
  savedAt: number | null;
}) {
  const offline = !useCanReachServer();
  // The label adds the date once the save is from an earlier day: it changes at midnight only.
  const today = useToday();
  const trouble = offline || Boolean(problem);
  const showPill = !trouble && savedAt !== null && part !== 'notice';
  const showNotice = trouble && part !== 'pill';
  const pillLabel = savedAt === null ? '' : freshnessLabel(savedAt, today);
  return (
    <Room gap={gap} shown={showPill || showNotice}>
      <LayoutAnimationConfig skipEntering>
        {showPill ? <StatusPill kind="live" label={part === 'pill' ? pillLabel.replace('Saved, updated', 'Updated') : pillLabel} /> : null}
        {showNotice ? <Notice offline={offline} problem={problem} savedAt={savedAt} today={today} /> : null}
      </LayoutAnimationConfig>
    </Room>
  );
}

const FLOW = { position: 'relative' } as const;
const OUT_OF_FLOW = { left: 0, position: 'absolute', right: 0, top: 0 } as const;

const styles = StyleSheet.create({ room: { overflow: 'hidden' } });
