import { motion, useAppTheme } from '@citius/ui';
import { type ReactNode, useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, GestureStateManager, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { haptic } from '@/lib/haptic';

import { flightMotion, hideFlight, type Rect, showFlightAt } from '../journeys/flight';
import { GROW_MS, hasLanded, REVEAL_MS } from '../journeys/grown-trip';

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
/** Dragged this far, the page's corners are fully rounded, like the card it goes back into. */
const ROUND_BY = 48;
/** The page coming up over the landed photo. */
const REVEAL = { duration: REVEAL_MS, easing: Easing.out(Easing.quad) };
/** How long past the grow's end the page waits for it before coming up anyway. */
const REVEAL_LATE_MS = 250;

/**
 * Drag a trip back into its card (board pick 33): at the top of the page, a downward pull takes
 * the whole page under the finger. It shrinks and follows, rounded like a card, over Journeys
 * (still drawn under the trip: see the trip route's options in `app-shell.tsx`) with a dimming
 * veil, the card's slot empty. Let go past the line (or flung past it) and, in the same UI frame,
 * the page goes and Journeys' copy of the photo takes its place at the same rect (`flying`); the
 * page then hands that rect and the finger's speed to Journeys, which flies the card the rest of
 * the way home while the route pops under it. Short of the line, the page springs back with the
 * finger's speed and a light tap. A pull that starts sideways, or while the page is scrolled, is
 * left to the scroll. At rest the page is square to the screen; its corners round as it is pulled.
 *
 * `revealOnLanding` (Android, while the photo is in flight): the trip is pushed as the grow starts
 * and mounts under the flying photo, so the page stays unseen until the photo lands, then comes up
 * over it in `REVEAL_MS`, on the UI thread, ending as the grow does (see `grown-trip.ts`).
 */
export function DragBack({
  children,
  enabled,
  flying,
  heroHeight,
  onRelease,
  revealOnLanding = false,
  scrollY,
}: {
  children: ReactNode;
  enabled: boolean;
  /** The page grew out of a Journeys card whose photo can fly it home. */
  flying: boolean;
  heroHeight: number;
  onRelease: (rect: Rect, velocityY: number) => void;
  /** Hidden until the flying photo lands (read once, as the page mounts). */
  revealOnLanding?: boolean;
  scrollY: SharedValue<number>;
}) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const { height, width } = useWindowDimensions();
  const drag = useSharedValue(0);
  const released = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const [waitsForLanding] = useState(revealOnLanding);
  const revealed = useSharedValue(waitsForLanding ? 0 : 1);
  useAnimatedReaction(
    () => hasLanded(flightMotion.progress.get()),
    (landed) => {
      if (waitsForLanding && landed && revealed.get() === 0) revealed.set(withTiming(1, REVEAL));
    }
  );
  // Should the grow never finish (cut short), the page still comes up just after it would have.
  useEffect(() => {
    if (!waitsForLanding) return;
    const timer = setTimeout(() => {
      if (revealed.get() === 0) revealed.set(withTiming(1, REVEAL));
    }, GROW_MS + REVEAL_LATE_MS);
    return () => clearTimeout(timer);
  }, [revealed, waitsForLanding]);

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
      borderRadius: interpolate(d, [0, ROUND_BY], [0, theme.radius.hero], Extrapolation.CLAMP),
      opacity: (1 - released.get()) * revealed.get(),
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
        <Animated.View style={[styles.fill, enabled ? styles.clip : null, page]}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  fill: { flex: 1 },
});
