import { motion, useAppTheme } from '@citius/ui';
import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, GestureStateManager, usePanGesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Extrapolation, interpolate, type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { haptic } from '@/lib/haptic';

import { hideFlight, type Rect, showFlightAt } from '../journeys/flight';

/** Where a fling was heading if the finger had kept decelerating (Apple's decay). */
function project(velocity: number) {
  'worklet';
  const rate = 0.998;
  return ((velocity / 1000) * rate) / (1 - rate);
}

/** How small the page gets under the finger: a quarter of the way down, by the time it has dragged half the screen. */
function scaleFor(drag: number, screen: number) {
  'worklet';
  return 1 - Math.min(drag / screen, 0.5) * 0.5;
}

/** Past this, by distance or by where the fling was going, the trip goes back into its card. */
const LET_GO = 140;
/** Pull this far before the page takes the touch from the scroll. */
const SLOP = 12;

/**
 * Drag a trip back into its card (board pick 33): at the top of the page, a downward pull takes
 * the whole page under the finger. It shrinks and follows, rounded like a card, over Journeys
 * (still drawn under the trip: see the trip route's options in `app-shell.tsx`) with a dimming
 * veil, the card's slot empty. Let go past the line (or flung past it) and, in the same UI frame,
 * the page goes and Journeys' copy of the photo takes its place at the same rect (`flying`); the
 * page then hands that rect and the finger's speed to Journeys, which flies the card the rest of
 * the way home while the route pops under it. Short of the line, the page springs back with the
 * finger's speed and a light tap. A pull that starts sideways, or while the page is scrolled, is
 * left to the scroll.
 */
export function DragBack({
  children,
  enabled,
  flying,
  heroHeight,
  onRelease,
  scrollY,
}: {
  children: ReactNode;
  enabled: boolean;
  /** The page grew out of a Journeys card whose photo can fly it home. */
  flying: boolean;
  heroHeight: number;
  onRelease: (rect: Rect, velocityY: number) => void;
  scrollY: SharedValue<number>;
}) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const { height, width } = useWindowDimensions();
  const drag = useSharedValue(0);
  const released = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  const pan = usePanGesture({
    enabled: enabled && !reduced,
    manualActivation: true,
    onActivate: () => {
      'worklet';
      cancelAnimation(drag);
      if (flying) hideFlight();
    },
    onDeactivate: (event) => {
      'worklet';
      const projected = drag.get() + project(event.velocityY);
      if (projected > LET_GO) {
        const s = scaleFor(drag.get(), height);
        const rect = { height: heroHeight * s, width: width * s, x: (width / 2) * (1 - s), y: (height / 2) * (1 - s) + drag.get() * 0.5 };
        if (flying) showFlightAt(rect);
        released.set(1);
        scheduleOnRN(onRelease, rect, event.velocityY);
        return;
      }
      drag.set(withSpring(0, { ...motion.spring.release, velocity: event.velocityY }));
      if (drag.get() > SLOP) scheduleOnRN(haptic, 'light');
    },
    onTouchesDown: (event) => {
      'worklet';
      const touch = event.changedTouches[0];
      if (!touch) return;
      startX.set(touch.absoluteX);
      startY.set(touch.absoluteY);
    },
    onTouchesMove: (event) => {
      'worklet';
      const touch = event.changedTouches[0];
      if (!touch) return;
      const dy = touch.absoluteY - startY.get();
      const dx = touch.absoluteX - startX.get();
      if (scrollY.get() > 2 || dy < -6 || Math.abs(dx) > Math.abs(dy) + 6) {
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      if (dy > SLOP) GestureStateManager.activate(event.handlerTag);
    },
    onUpdate: (event) => {
      'worklet';
      drag.set(Math.max(0, event.translationY));
    },
  });

  const page = useAnimatedStyle(() => {
    const d = drag.get();
    return {
      opacity: 1 - released.get(),
      transform: [{ translateY: d * 0.5 }, { scale: scaleFor(d, height) }],
    };
  });
  const dim = useAnimatedStyle(() => ({
    opacity: (1 - released.get()) * interpolate(drag.get(), [0, height / 2], [0, 0.55], Extrapolation.CLAMP),
  }));

  return (
    <View style={styles.fill}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.photoBase }, dim]} />
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.fill, enabled ? { borderRadius: theme.radius.hero, overflow: 'hidden' } : null, page]}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
