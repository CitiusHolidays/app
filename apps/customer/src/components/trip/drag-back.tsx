import { EASE_OUT, haptic, motion, useAppTheme } from '@citius/ui';
import { type ReactNode, useEffect, useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, GestureStateManager, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { flightMotion, hideFlight, type Rect, showFlightAt } from '../journeys/flight';
import { dragBackExit, GROW_MS, hasLanded, LANDING_WAIT_MS, REVEAL_MS } from '../journeys/grown-trip';
import { follow, heroRectAt, pageTransform, pastLine, slopFor } from './drag-back-motion';

/** How far down the pull goes before the page takes it from the scroll (`slopFor`). */
const ACTIVATE_AT = slopFor(Platform.OS);
/** The page coming up over the landed photo. */
const REVEAL = { duration: REVEAL_MS, easing: EASE_OUT };
/** The page leaving where no photo flies home (`dragBackExit`: fade). */
const FADE_OUT = { duration: motion.exit, easing: EASE_OUT };
/** How long past the grow's end the page waits for it before coming up anyway. */
const REVEAL_LATE_MS = 250;
/** Where the page's reveal is: waiting for the landing, waiting (capped) for its first paint, under way. */
const WAITING = 0;
const HELD = 1;
const STARTED = 2;

/**
 * Drag a trip back into its card (board pick 33): at the top of the page, a downward pull takes
 * the whole page under the finger. It shrinks around the point it was grabbed, so that point stays
 * under the finger, and follows 1:1, rounded like a card, over Journeys (still drawn under the
 * trip: see the trip route's options in `app-shell.tsx`) with a dimming veil, the card's slot
 * empty. Pushed back up past where it was grabbed, it resists (rubber band). The moment the drag
 * would send it home if let go (past the line, or flung past it), one `selection` tick; another if
 * it comes back and crosses again, none on release (`pastLine`).
 *
 * Let go past the line and, in the same UI frame, the page goes and Journeys' copy of the photo
 * takes its place at the same rect (`flying`); the page then hands that rect and the finger's speed
 * to Journeys, which flies the card the rest of the way home while the route pops under it. With
 * no card to fly into, or under reduced motion, the page fades out instead (`dragBackExit`). Short
 * of the line, the page springs back with the finger's speed (reduced motion: settles, no
 * overshoot). A pull that starts sideways, or while the page is scrolled, is left to the scroll.
 * At rest the page is square to the screen; its corners round in one step as the drag takes it
 * (after the slop it has already shrunk, so the step does not show), not frame by frame.
 *
 * `revealOnLanding` (Android, while the photo is in flight): the trip is pushed as the grow starts
 * and mounts under the flying photo, so the page stays unseen until the photo lands and the page
 * has painted (laid out, its hero photo drawn; at most `LANDING_WAIT_MS` after the landing), then
 * comes up over it in `REVEAL_MS`, on the UI thread (see `grown-trip.ts`).
 */
export function DragBack({
  children,
  flying,
  heroHeight,
  onRelease,
  revealOnLanding = false,
  scrollY,
}: {
  children: ReactNode;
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
  const exit = dragBackExit(Platform.OS, reduced, flying);
  const drag = useSharedValue(0);
  const past = useSharedValue(false);
  const rounded = useSharedValue(0);
  const released = useSharedValue(0);
  const startX = useSharedValue(0);
  /** Where the finger came down: the drag's start, and the point that stays under the finger. */
  const startY = useSharedValue(0);
  const laidOut = useSharedValue(false);
  /** The drag has the page: from here the pull is the page's, whichever way it goes. */
  const taken = useSharedValue(false);
  const [waitsForLanding] = useState(revealOnLanding);
  const revealed = useSharedValue(waitsForLanding ? 0 : 1);
  const reveal = useSharedValue(WAITING);
  useAnimatedReaction(
    () => ({ landed: hasLanded(flightMotion.progress.get()), painted: laidOut.get() && flightMotion.heroDrawn.get() }),
    ({ landed, painted }) => {
      if (!waitsForLanding || !landed || reveal.get() === STARTED) return;
      if (painted) {
        reveal.set(STARTED);
        revealed.set(withTiming(1, REVEAL));
      } else if (reveal.get() === WAITING) {
        // Landed before the page has painted (a slow phone): give it a moment, never more.
        reveal.set(HELD);
        revealed.set(withDelay(LANDING_WAIT_MS, withTiming(1, REVEAL)));
      }
    }
  );
  // Should the grow never finish (cut short), the page still comes up just after it would have.
  useEffect(() => {
    if (!waitsForLanding) return;
    const timer = setTimeout(() => {
      if (revealed.get() === 0 && reveal.get() === WAITING) revealed.set(withTiming(1, REVEAL));
    }, GROW_MS + REVEAL_LATE_MS);
    return () => clearTimeout(timer);
  }, [reveal, revealed, waitsForLanding]);

  const pan = usePanGesture({
    manualActivation: true,
    onActivate: () => {
      'worklet';
      cancelAnimation(drag);
      taken.set(true);
      past.set(false);
      rounded.set(1);
      if (flying) hideFlight();
    },
    onDeactivate: (event) => {
      'worklet';
      const d = drag.get();
      if (pastLine(past.get(), d, event.velocityY)) {
        const rect = heroRectAt(d, startY.get(), { height, width }, heroHeight);
        if (exit === 'fly') {
          showFlightAt(rect);
          released.set(1);
          scheduleOnRN(onRelease, rect, event.velocityY);
        } else if (exit === 'fade') {
          released.set(
            withTiming(1, FADE_OUT, (finished) => {
              if (finished) scheduleOnRN(onRelease, rect, event.velocityY);
            })
          );
        } else {
          scheduleOnRN(onRelease, rect, event.velocityY);
        }
        return;
      }
      past.set(false);
      const spring = reduced ? { ...motion.spring.settle, overshootClamping: true } : motion.spring.release;
      drag.set(
        withSpring(0, { ...spring, velocity: event.velocityY }, (finished) => {
          // Square again only once it is home; grabbed on the way, it stays rounded.
          if (finished) rounded.set(0);
        })
      );
    },
    onTouchesDown: (event) => {
      'worklet';
      const touch = event.changedTouches[0];
      // A second finger never moves the grab point (the page would jump to it).
      if (!touch || event.numberOfTouches > 1) return;
      taken.set(false);
      startX.set(touch.absoluteX);
      startY.set(touch.absoluteY);
    },
    onTouchesMove: (event) => {
      'worklet';
      const touch = event.changedTouches[0];
      if (!touch) return;
      // Once it has the page, pushing back up past the start is the rubber band, not a scroll.
      if (taken.get()) return;
      const dy = touch.absoluteY - startY.get();
      const dx = touch.absoluteX - startX.get();
      if (scrollY.get() > 2 || dy < -6 || Math.abs(dx) > Math.abs(dy) + 6) {
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      if (dy > ACTIVATE_AT) GestureStateManager.activate(event.handlerTag);
    },
    onUpdate: (event) => {
      'worklet';
      // From where the finger came down, not the pan's translation: that restarts when the pan
      // activates, past the slop, and the page would trail the finger by the slop all the way.
      const d = follow(event.absoluteY - startY.get(), height);
      drag.set(d);
      const next = pastLine(past.get(), d, event.velocityY);
      if (next === past.get()) return;
      past.set(next);
      // Once per crossing, in the frame it crosses (never per frame, never on release).
      if (next) scheduleOnRN(haptic, 'selection');
    },
  });

  const page = useAnimatedStyle(() => {
    const { scale, translateY } = pageTransform(drag.get(), startY.get(), height);
    return {
      opacity: (1 - released.get()) * revealed.get(),
      transform: [{ translateY }, { scale }],
    };
  });
  // Its own style, so the corners repaint only when they change (twice a drag), not every frame.
  const corners = useAnimatedStyle(() => ({ borderRadius: rounded.get() * theme.radius.hero }));
  const dim = useAnimatedStyle(() => ({
    opacity: (1 - released.get()) * interpolate(drag.get(), [0, height / 2], [0, 0.55], Extrapolation.CLAMP),
  }));

  return (
    <View style={styles.fill}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.photoBase }, dim]} />
      <GestureDetector gesture={pan}>
        <Animated.View onLayout={() => laidOut.set(true)} style={[styles.fill, styles.clip, corners, page]}>
          {children}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  fill: { flex: 1 },
});
