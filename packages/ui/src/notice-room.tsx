import type { ReactNode } from "react";
import { type LayoutChangeEvent, StyleSheet } from "react-native";
import Animated, { ReduceMotion, type SharedValue, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";

import { EASE_OUT } from "./entrances";
import { useReducedMotion } from "./reduced-motion";
import { motion } from "./tokens";

/** The room opening (as a notice fades in) and closing (quicker, as it fades out). */
const ROOM_OPEN = { duration: motion.contentInsert, easing: EASE_OUT };
const ROOM_CLOSE = { duration: motion.exit, easing: EASE_OUT };
/** A change at once, after a hold (reduced motion). */
const SNAP = { duration: 0 };

/**
 * Holds the room to `next` points tall. The first measure (the notice as the screen opened) and
 * reduced motion take it at once (reduced motion closes it once the notice has faded out); a later
 * change eases there, so what sits under the notice slides rather than jumps. `open` takes the screen's gap next to the room in and out with it, so an empty
 * room takes no room at all. Written together on the UI thread, so both land in the same frame.
 */
export function resizeRoom(height: SharedValue<number>, open: SharedValue<number>, next: number, reduced: boolean) {
  "worklet";
  const target = Math.round(next);
  const was = height.get();
  const gap = target > 0 ? 1 : 0;
  if (was < 0) {
    height.set(target);
    open.set(gap);
    return;
  }
  if (reduced) {
    if (target < was) {
      // The notice fades out (NOTICE_OUT) in the room it had; the room goes once it has faded.
      height.set(withDelay(motion.exit, withTiming(target, SNAP), ReduceMotion.Never));
      open.set(withDelay(motion.exit, withTiming(gap, SNAP), ReduceMotion.Never));
    } else {
      height.set(target);
      open.set(gap);
    }
    return;
  }
  if (target === was) return;
  const timing = target > was ? ROOM_OPEN : ROOM_CLOSE;
  height.set(withTiming(target, timing));
  open.set(withTiming(gap, timing));
}

/**
 * The room for a status notice that comes and goes (an offline line, a freshness stamp) (F6): its
 * height follows what it holds, so the notice arriving slides the blocks under it down (200 ms,
 * ease-out) and its going closes the gap (150 ms), plain views and a virtualized list's rows alike,
 * with no layout animation on each of them. It is the one box whose size moves, for an occasional
 * event (P4). Until its first measure it sizes itself, so a screen opened offline shows the notice
 * in place on its first frame. Reduced motion: the room changes at once and the notice only fades;
 * a closing room waits for the notice's 150 ms fade-out, so the fade is not cut off.
 *
 * `gap` is the space the screen keeps between its blocks, and `edge` the side of the room it falls
 * on: 'top' when blocks come before the room, 'bottom' when the room is first and blocks follow.
 * An empty room takes that gap back, so the screen lays out as if it were not there.
 */
export function NoticeRoom({
  children,
  edge = "top",
  gap = 0,
  shown,
}: {
  children: ReactNode;
  edge?: "top" | "bottom";
  gap?: number;
  /** Whether it holds a notice as it first draws. */
  shown: boolean;
}) {
  const reduced = useReducedMotion();
  // Below 0: not measured yet, so the box takes its content's own height.
  const height = useSharedValue(shown ? -1 : 0);
  const open = useSharedValue(shown ? 1 : 0);
  const style = useAnimatedStyle(() => {
    const margin = -gap * (1 - open.get());
    const side = edge === "top" ? { marginTop: margin } : { marginBottom: margin };
    const held = height.get();
    return held < 0 ? side : { height: held, ...side };
  });
  // Once the room holds a height, what it holds leaves the flow. Laid out inside a box of fixed
  // height that clips, it would be measured no taller than that box (Yoga), so a notice arriving
  // in an empty room would measure 0 and never open it. Out of the flow it keeps its own height.
  const content = useAnimatedStyle(() => (height.get() < 0 ? FLOW : OUT_OF_FLOW));
  const measure = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.height;
    scheduleOnUI(() => {
      "worklet";
      resizeRoom(height, open, next, reduced);
    });
  };
  // The room is layout only: TalkBack and agent-device would otherwise list it as a group named
  // by its test id. "no" drops just this view; the notice inside stays reachable.
  return (
    <Animated.View importantForAccessibility="no" style={[styles.room, style]} testID="notice-room">
      <Animated.View onLayout={measure} style={content}>
        {children}
      </Animated.View>
    </Animated.View>
  );
}

const FLOW = { position: "relative" } as const;
const OUT_OF_FLOW = { left: 0, position: "absolute", right: 0, top: 0 } as const;

const styles = StyleSheet.create({ room: { overflow: "hidden" } });
