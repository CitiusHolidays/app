import { EASE_OUT, haptic, motion, useAppTheme, useReducedMotion } from '@citius/ui';
import { createContext, type ReactElement, type ReactNode, use } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, GestureStateManager, type NativeGesture, useNativeGesture, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Extrapolation,
  interpolate,
  ReduceMotion,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { flightMotion, pageTooSoon, pageTouched, pullTo, sendTo, takeHold } from '../journeys/flight';
import { ARRIVES_AT } from '../journeys/flight-geometry';
import { crossedLine, landsAt, pulledTo, pullSpeed, turnsUp } from '../journeys/flight-pull';
import { dragBackExit } from '../journeys/grown-trip';
import { crossLine, follow, pageTransform, pastLine, slopFor, unfollow } from './drag-back-motion';

const { goal, held, heroDrawn, laidOut, progress, wall } = flightMotion;
/** An opacity nobody can see, and at which iOS still draws. */
const UNSEEN = 0.001;

/** How far down the pull goes before the page takes it from the scroll (`slopFor`). */
const ACTIVATE_AT = slopFor(Platform.OS);
/**
 * The page leaving on Android (`dragBackExit`: fade), reduced motion
 * included (G1: "the trip fades out over 150"), which is why it never defers to the system setting:
 * Reanimated would otherwise make it a cut.
 */
const FADE_OUT = { duration: motion.exit, easing: EASE_OUT, reduceMotion: ReduceMotion.Never };
/**
 * A short pull let go under reduced motion (G1): it settles home, no overshoot and no fling
 * carried into it. Set never to defer to the system, or Reanimated snaps it home in one frame.
 */
const SETTLE_HOME = { ...motion.spring.settle, overshootClamping: true, reduceMotion: ReduceMotion.Never };
/** Where iOS's scroll and the drag-back meet: the page's ScrollView, which waits on the pan (`DragBackScroll`). */
const BLOCKS_SCROLL = Platform.OS === 'ios';
/** The page's scroll as a gesture, for `DragBackScroll` (iOS only). */
const ScrollGesture = createContext<NativeGesture | null>(null);

/**
 * Wraps the trip page's ScrollView (its only child) so, on iOS, its scrolling waits for the
 * drag-back to decide: the pull at the top is the page's from the first point, and the
 * drag-back fails at once for anything else (sideways, upward, the page scrolled), leaving the
 * scroll as it was. Without it, UIKit's scroll pan takes the touch before the 12 pt slop and the
 * page never moves (B2). Android keeps its own order (the page takes the pull under the system
 * slop, `ANDROID_SLOP`), so this draws the child alone there.
 */
export function DragBackScroll({ children }: { children: ReactElement }) {
  const gesture = use(ScrollGesture);
  if (!gesture) return children;
  return <GestureDetector gesture={gesture}>{children}</GestureDetector>;
}
/**
 * Drag a trip back from the top of its page (board pick 33).
 *
 * `flown` (it came through its window): the pull is the opening run backwards. The page stands
 * still and the finger moves `flightMotion.progress`, so the wall and the window close in around
 * the place; let go past the line and it goes on to the seat, short of it and it opens again. The
 * layer over the app draws all of it (`journeys/flight.ts`), and the page is only hidden under it.
 *
 * Else the page itself comes away under the finger: it shrinks around the point it was grabbed, so
 * that point stays under the finger, and follows 1:1, rounded like a card, over Journeys with a
 * dimming veil. Pushed back up past where it was grabbed, it resists (rubber band). Let go past the
 * line, or flung past it, it fades out (`dragBackExit`); short of it, it springs back with the
 * finger's speed (reduced motion: settles, no overshoot); a finger that lands on it on the way
 * catches it where it is and carries on. At rest the page is square to the screen; its corners
 * round in one step as the drag takes it, not frame by frame.
 *
 * Either way, one `selection` tick the moment it crosses the line, another if it comes back and
 * crosses again, none on release. A pull that starts sideways, or while the page is scrolled, is
 * left to the scroll.
 */
export function DragBack({
  children,
  flown,
  onRelease,
  scrollY,
}: {
  children: ReactNode;
  /** The page was opened through its Journeys window, and goes back through it. */
  flown: boolean;
  /** A page dragged away is to close. A flown one closes once it is back in its seat. */
  onRelease: () => void;
  scrollY: SharedValue<number>;
}) {
  const theme = useAppTheme();
  const reduced = useReducedMotion();
  const { height } = useWindowDimensions();
  const drag = useSharedValue(0);
  /** Whether the page has crossed the line, for the one haptic per crossing. */
  const crossed = useSharedValue(false);
  const rounded = useSharedValue(0);
  const released = useSharedValue(0);
  const startX = useSharedValue(0);
  /** Where the page was grabbed: the point it shrinks around, which stays under the finger. */
  const startY = useSharedValue(0);
  /**
   * Where the finger would have come down for the page to be where it is: the touch itself for a
   * page at rest, further up for a page caught on its way back, so the drag carries on from there.
   */
  const originY = useSharedValue(0);
  /** Where the opening was as the finger took it, and the finger's last way (`landsAt`). */
  const from = useSharedValue(1);
  const direction = useSharedValue(0);
  const lastY = useSharedValue(0);
  const lowest = useSharedValue(0);
  /** The drag has the page: from here the pull is the page's, whichever way it goes. */
  const taken = useSharedValue(false);
  /** Let go past the line: the page is on its way out, and a touch no longer catches it. */
  const going = useSharedValue(false);

  // The page's own scroll, as a gesture the pan can hold (iOS). RN's content touches stay as they
  // were: not delayed while the scroll decides.
  const scroll = useNativeGesture({ delaysChildPressedState: false, enabled: BLOCKS_SCROLL });
  const pan = usePanGesture({
    block: BLOCKS_SCROLL ? scroll : undefined,
    manualActivation: true,
    onActivate: () => {
      'worklet';
      if (going.get()) return;
      taken.set(true);
      if (flown) {
        takeHold();
        from.set(progress.get());
        // From where the pull took hold, so the place does not jump by the slop.
        originY.set(originY.get() + ACTIVATE_AT);
        crossed.set(false);
        direction.set(0);
        lastY.set(originY.get());
        lowest.set(originY.get());
        return;
      }
      cancelAnimation(drag);
      // A page caught past the line counts as crossed, without a tick: it has not crossed now.
      crossed.set(crossLine(false, drag.get()));
      rounded.set(1);
    },
    onDeactivate: (event) => {
      'worklet';
      // Released once already: the page is leaving, and a second release would close twice.
      if (going.get() || !taken.get()) return;
      if (flown) {
        if (!held.get()) return;
        const velocity = pullSpeed(event.velocityY);
        const to = landsAt({ crossed: crossed.get(), direction: direction.get(), from: from.get(), goal: goal.get(), p: progress.get(), velocity });
        sendTo(to, velocity);
        return;
      }
      if (pastLine(crossed.get(), drag.get(), event.velocityY)) {
        going.set(true);
        if (dragBackExit(Platform.OS) === 'native') {
          scheduleOnRN(onRelease);
          return;
        }
        released.set(
          withTiming(1, FADE_OUT, (finished) => {
            if (finished) scheduleOnRN(onRelease);
          })
        );
        return;
      }
      crossed.set(false);
      const spring = reduced ? SETTLE_HOME : { ...motion.spring.release, velocity: event.velocityY };
      drag.set(
        withSpring(0, spring, (finished) => {
          // Square again only once it is home; grabbed on the way, it stays rounded.
          if (finished) rounded.set(0);
        })
      );
    },
    onTouchesDown: (event) => {
      'worklet';
      if (flown) pageTouched();
      // A page on its way out is never taken again: a touch now would move its grab point (the
      // fading page jumps) or start a second release.
      if (going.get()) {
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      const touch = event.changedTouches[0];
      // A second finger never moves the grab point (the page would jump to it).
      if (!touch || event.numberOfTouches > 1) return;
      taken.set(false);
      startX.set(touch.absoluteX);
      const at = drag.get();
      if (Math.abs(at) > 0.5) {
        // Grabbed again on its way back: caught where it is, at once, with no slop to pull through.
        // It keeps shrinking around the point first grabbed, so nothing on it moves as it is caught.
        cancelAnimation(drag);
        originY.set(touch.absoluteY - unfollow(at, height));
        GestureStateManager.activate(event.handlerTag);
        return;
      }
      startY.set(touch.absoluteY);
      originY.set(touch.absoluteY);
    },
    onTouchesMove: (event) => {
      'worklet';
      const touch = event.changedTouches[0];
      if (!touch || going.get()) return;
      // Once it has the page, pushing back up past the start is the rubber band, not a scroll.
      if (taken.get()) return;
      const dy = touch.absoluteY - originY.get();
      const dx = touch.absoluteX - startX.get();
      if (scrollY.get() > 2 || dy < -6 || Math.abs(dx) > Math.abs(dy) + 6) {
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      if (dy > ACTIVATE_AT) GestureStateManager.activate(event.handlerTag);
    },
    onUpdate: (event) => {
      'worklet';
      if (going.get()) return;
      const was = crossed.get();
      let next: boolean;
      if (flown) {
        // Put away under the finger (the window changed size): it has nothing to move any more.
        if (!held.get()) return;
        const step = event.absoluteY - lastY.get();
        if (Math.abs(step) >= 1) direction.set(Math.sign(step));
        lastY.set(event.absoluteY);
        lowest.set(Math.max(lowest.get(), event.absoluteY));
        if (turnsUp(goal.get(), lowest.get(), event.absoluteY)) {
          sendTo(0, 0);
          return;
        }
        const p = pulledTo(from.get(), event.absoluteY - originY.get());
        pullTo(p);
        next = crossedLine(was, p);
      } else {
        // From where the finger came down, not the pan's translation: that restarts when the pan
        // activates, past the slop, and the page would trail the finger by the slop all the way.
        const d = follow(event.absoluteY - originY.get(), height);
        drag.set(d);
        next = crossLine(was, d);
      }
      if (next === was) return;
      crossed.set(next);
      // Once per crossing, in the frame it crosses (never per frame, never on release).
      if (next) scheduleOnRN(haptic, 'selection');
    },
  });

  const hidesCovered = Platform.OS === 'android';
  const page = useAnimatedStyle(() => {
    const { scale, translateY } = pageTransform(drag.get(), startY.get(), height);
    // Android draws what is covered as well, so once the page has been drawn it is left out for as
    // long as the layer hides it. iOS leaves it alone: hidden, it would be drawn for the first time
    // only as the photo arrives, and that is the one stall there is.
    const covered = hidesCovered && flown && progress.get() < ARRIVES_AT && laidOut.get() && heroDrawn.get();
    // Journeys is still to be seen through the wall coming in. iOS draws the page meanwhile, too faint
    // to see, so its first drawing is behind it; Android would do so again in every frame.
    const early = flown && pageTooSoon(wall.get(), goal.get(), progress.get());
    return {
      opacity: covered ? 0 : early ? (hidesCovered ? 0 : UNSEEN) : 1 - released.get(),
      transform: [{ translateY }, { scale }],
    };
  });
  // Its own style, so the corners repaint only when they change (twice a drag), not every frame.
  const corners = useAnimatedStyle(() => ({ borderRadius: rounded.get() * theme.radius.card }));
  const dim = useAnimatedStyle(() => ({
    opacity: (1 - released.get()) * interpolate(drag.get(), [0, height / 2], [0, 0.55], Extrapolation.CLAMP),
  }));

  return (
    <View style={styles.fill}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.navy }, dim]} />
      <GestureDetector gesture={pan}>
        <Animated.View onLayout={() => laidOut.set(true)} style={[styles.fill, styles.clip, corners, page]}>
          <ScrollGesture value={BLOCKS_SCROLL ? scroll : null}>{children}</ScrollGesture>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  fill: { flex: 1 },
});
