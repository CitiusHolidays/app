import { EASE_OUT, haptic, motion, useAppTheme, useReducedMotion } from '@citius/ui';
import { createContext, type ReactElement, type ReactNode, use, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, GestureStateManager, type NativeGesture, useNativeGesture, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Extrapolation,
  interpolate,
  ReduceMotion,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { flightMotion, hideFlight, type Rect, showFlightAt } from '../journeys/flight';
import { dragBackExit, flightDistance, GROW_MS, hasLanded, LANDING_WAIT_MS, REVEAL_MS } from '../journeys/grown-trip';
import { crossLine, follow, heroRectAt, pageTransform, pastLine, slopFor, unfollow } from './drag-back-motion';

/** How far down the pull goes before the page takes it from the scroll (`slopFor`). */
const ACTIVATE_AT = slopFor(Platform.OS);
/** The page coming up over the landed photo. */
const REVEAL = { duration: REVEAL_MS, easing: EASE_OUT };
/**
 * The page leaving where no photo flies home on Android (`dragBackExit`: fade), reduced motion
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
/** iOS: a page let go to fly home goes after this long should the pop not have started (`handsOff`). */
const POP_WAIT_MS = 600;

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
 * empty. Pushed back up past where it was grabbed, it resists (rubber band). The moment the page
 * crosses the line, one `selection` tick; another if it comes back and crosses again (`crossLine`),
 * none on release. Let go past it, or flung past it, and it goes home (`pastLine`).
 *
 * Let go past the line and, in the same UI frame, the page goes and Journeys' copy of the photo
 * takes its place at the same rect (`flying`); the page then hands that rect and the finger's speed
 * to Journeys, which flies the card the rest of the way home while the route pops under it. With
 * no card to fly into, or under reduced motion, the page fades out instead (`dragBackExit`: on
 * Android itself, over 150; on iOS with the route's own fade). Short
 * of the line, the page springs back with the finger's speed (reduced motion: settles, no
 * overshoot); a finger that lands on it on the way catches it where it is and carries on. A pull that starts sideways, or while the page is scrolled, is left to the scroll.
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
  /** Whether the page has crossed the line, for the one haptic per crossing (`crossLine`). */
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
  const laidOut = useSharedValue(false);
  /** The drag has the page: from here the pull is the page's, whichever way it goes. */
  const taken = useSharedValue(false);
  /** Let go past the line: the page is on its way home, and a touch no longer catches it. */
  const going = useSharedValue(false);
  const [waitsForLanding] = useState(revealOnLanding);
  const revealed = useSharedValue(waitsForLanding ? 0 : 1);
  const reveal = useSharedValue(WAITING);
  useAnimatedReaction(
    () => ({
      landed: hasLanded(flightMotion.progress.get(), flightDistance(flightMotion.from.get(), flightMotion.to.get())),
      painted: laidOut.get() && flightMotion.heroDrawn.get(),
    }),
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

  // iOS: a page let go to fly home stays where it was let go until the pop starts and Journeys,
  // with the photo's copy at the same rect, is drawn under it again (the trip screen reports it:
  // `flightMotion.popping`), and goes then, or after `POP_WAIT_MS` should the pop not start.
  // UIKit takes Journeys off screen while the trip covers it, so hiding the page at once showed
  // 5 or 6 blank frames (about 180 ms) before Journeys came back.
  const handsOff = Platform.OS === 'ios' && exit === 'fly';
  const handOff = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    flightMotion.popping.set(false);
    return () => clearTimeout(handOff.current);
  }, []);
  const letGo = (rect: Rect, velocityY: number) => {
    if (handsOff) handOff.current = setTimeout(() => released.set(1), POP_WAIT_MS);
    onRelease(rect, velocityY);
  };

  // The page's own scroll, as a gesture the pan can hold (iOS). RN's content touches stay as they
  // were: not delayed while the scroll decides.
  const scroll = useNativeGesture({ delaysChildPressedState: false, enabled: BLOCKS_SCROLL });
  const pan = usePanGesture({
    block: BLOCKS_SCROLL ? scroll : undefined,
    manualActivation: true,
    onActivate: () => {
      'worklet';
      if (going.get()) return;
      cancelAnimation(drag);
      taken.set(true);
      // A page caught past the line counts as crossed, without a tick: it has not crossed now.
      crossed.set(crossLine(false, drag.get()));
      rounded.set(1);
      if (flying) hideFlight();
    },
    onDeactivate: (event) => {
      'worklet';
      // Released once already: the page is leaving, and a second release would close twice.
      if (going.get()) return;
      const d = drag.get();
      if (pastLine(crossed.get(), d, event.velocityY)) {
        going.set(true);
        const rect = heroRectAt(d, startY.get(), { height, width }, heroHeight);
        if (exit === 'fly') {
          showFlightAt(rect);
          // Android draws Journeys under the trip, so the copy is already there: the page goes in
          // this frame. iOS draws Journeys only once the pop starts, so the page stays where it
          // was let go until then (`handsOff`); going now left the screen blank.
          if (!handsOff) released.set(1);
          scheduleOnRN(letGo, rect, event.velocityY);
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
      // From where the finger came down, not the pan's translation: that restarts when the pan
      // activates, past the slop, and the page would trail the finger by the slop all the way.
      const d = follow(event.absoluteY - originY.get(), height);
      drag.set(d);
      const was = crossed.get();
      const next = crossLine(was, d);
      if (next === was) return;
      crossed.set(next);
      // Once per crossing, in the frame it crosses (never per frame, never on release).
      if (next) scheduleOnRN(haptic, 'selection');
    },
  });

  /** How far the page has gone (1: gone): released, or on iOS let go to fly and the pop under way. */
  const gone = useDerivedValue(() => (handsOff && going.get() && flightMotion.popping.get() ? 1 : released.get()));
  const page = useAnimatedStyle(() => {
    const { scale, translateY } = pageTransform(drag.get(), startY.get(), height);
    return {
      opacity: (1 - gone.get()) * revealed.get(),
      transform: [{ translateY }, { scale }],
    };
  });
  // Its own style, so the corners repaint only when they change (twice a drag), not every frame.
  const corners = useAnimatedStyle(() => ({ borderRadius: rounded.get() * theme.radius.hero }));
  const dim = useAnimatedStyle(() => ({
    opacity: (1 - gone.get()) * interpolate(drag.get(), [0, height / 2], [0, 0.55], Extrapolation.CLAMP),
  }));

  return (
    <View style={styles.fill}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.photoBase }, dim]} />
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
