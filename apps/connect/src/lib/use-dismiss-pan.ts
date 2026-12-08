import { EASE_OUT, motion } from '@citius/ui';
import { useWindowDimensions } from 'react-native';
import { GestureStateManager, usePanGesture } from 'react-native-gesture-handler';
import {
  cancelAnimation,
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

import { DISMISS_SHARE, dragFromPosition, dragPosition, shouldDismiss } from './dismiss-pan';

/** How dark the screen underneath is while the surface rests on it; it clears as the surface goes. */
const VEIL = 0.55;
/** Pull down this far before the surface takes the touch (under the scroll's own slop of 8 dp). */
const SLOP = 6;
/** Scrolled further than this, a pull down scrolls back up rather than closing. */
const AT_TOP = 2;

/**
 * Pull a full-screen surface down to dismiss it (MOTION-AUDIT E9 and G7). While the finger is down
 * the surface is the finger: 1:1 downward, rubber-banded above where it rests. Let go past a
 * quarter of the screen, or flick down faster than 800 pt/s, and it leaves with `spring.sheet`
 * carrying the finger's speed; `onDismiss` runs the frame it is off screen. Otherwise it springs
 * back (`spring.snapBack`, from the finger's speed). A touch catches it mid-spring, either way.
 *
 * Reduced motion keeps the tracking; only the release changes: the surface fades out where it
 * was let go, and a snap-back settles without overshoot.
 *
 * A pull that starts upward or sideways, or while `scrollY` (the surface's own scroll) is away from
 * the top, is left to the scroll.
 *
 * Everything runs on the UI thread; React renders once, not per frame. The page style moves the
 * surface; the veil style dims what is under it (a transparent screen shows the one below).
 */
export function useDismissPan({
  enabled,
  onDismiss,
  scrollY,
}: {
  enabled: boolean;
  onDismiss: () => void;
  scrollY?: SharedValue<number>;
}) {
  const reduced = useReducedMotion();
  const { height } = useWindowDimensions();
  const position = useSharedValue(0);
  const opacity = useSharedValue(1);
  const start = useSharedValue(0);
  const touchX = useSharedValue(0);
  const touchY = useSharedValue(0);
  const active = useSharedValue(false);
  const closing = useSharedValue(false);
  const gone = useSharedValue(false);

  const settle = (velocity: number) => {
    'worklet';
    position.set(withSpring(0, { ...(reduced ? motion.spring.settle : motion.spring.snapBack), velocity }));
  };

  const dismissed = () => {
    'worklet';
    if (gone.get()) return;
    gone.set(true);
    scheduleOnRN(onDismiss);
  };

  const gesture = usePanGesture({
    enabled,
    manualActivation: true,
    onActivate: () => {
      'worklet';
      active.set(true);
    },
    // A touch catches the surface wherever it is, even on its way out.
    onBegin: () => {
      'worklet';
      if (gone.get()) return;
      cancelAnimation(position);
      if (closing.get()) {
        closing.set(false);
        cancelAnimation(opacity);
        opacity.set(withTiming(1, { duration: motion.quick, easing: EASE_OUT }));
      }
      start.set(dragFromPosition(position.get(), height));
    },
    onDeactivate: (event) => {
      'worklet';
      const released = position.get();
      if (!shouldDismiss({ distance: height * DISMISS_SHARE, position: released, velocity: event.velocityY })) {
        settle(event.velocityY);
        return;
      }
      closing.set(true);
      if (reduced) {
        opacity.set(
          withTiming(0, { duration: motion.exit, easing: EASE_OUT }, (finished) => {
            if (finished && closing.get()) dismissed();
          })
        );
        return;
      }
      position.set(withSpring(height, { ...motion.spring.sheet, velocity: event.velocityY }));
    },
    // A touch that never became a drag let go of a surface it had caught: send it home.
    onFinalize: () => {
      'worklet';
      if (!active.get() && !closing.get() && position.get() !== 0) settle(0);
      active.set(false);
    },
    onTouchesDown: (event) => {
      'worklet';
      const touch = event.changedTouches[0];
      if (!touch) return;
      touchX.set(touch.absoluteX);
      touchY.set(touch.absoluteY);
    },
    onTouchesMove: (event) => {
      'worklet';
      const touch = event.changedTouches[0];
      if (!touch || active.get()) return;
      const dy = touch.absoluteY - touchY.get();
      const dx = touch.absoluteX - touchX.get();
      // A surface already moving (caught mid-spring) takes the touch whichever way it goes.
      const moving = position.get() !== 0;
      if (!moving && ((scrollY?.get() ?? 0) > AT_TOP || dy < -SLOP || Math.abs(dx) > Math.abs(dy) + SLOP)) {
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      if (Math.abs(dy) > SLOP) GestureStateManager.activate(event.handlerTag);
    },
    onUpdate: (event) => {
      'worklet';
      position.set(dragPosition(start.get() + event.translationY, height));
    },
  });

  // Off screen is gone: close in that frame rather than wait out the spring's settle.
  useAnimatedReaction(
    () => closing.get() && position.get() >= height,
    (off) => {
      if (off) dismissed();
    }
  );

  const page = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ translateY: position.get() }] }));
  const veil = useAnimatedStyle(() => ({
    opacity: opacity.get() * interpolate(position.get(), [0, height], [VEIL, 0], Extrapolation.CLAMP),
  }));

  return { gesture, page, veil };
}
