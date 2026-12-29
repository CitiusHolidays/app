import { useAppTheme } from '@citius/ui';
import { type ReactNode, useEffect } from 'react';
import { AppState, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { FullWindowOverlay } from 'react-native-screens';

import { DestinationCover } from '@/components/destination-cover';
import { verticalGradient } from '@/components/gradient';
import { waterColours } from '@/features/trips/cover';

import { clearFlight, fingerGone, type Flight, flightMotion, layerDrawn, layerGone, layerKey, layerTakes, pullTo, sendTo, settleFlight, takeHold, useFlight, useUpNext, windowTakes } from './flight';
import { ARRIVES_AT, holds, layerOver, openingAt, photoAt, span } from './flight-geometry';
import { landsAt, pulledTo, pullSpeed, TAKES_AFTER, TAKES_AFTER_MS, turnsUp } from './flight-pull';
import { FlightWindow } from './flight-window';

const { away, awake, closedBy, flying, goal, held, heroDrawn, laidOut, progress, shown, touched, uncovered } = flightMotion;

/** The page comes up this quickly should it be ready only after the photo has arrived. */
const PAGE_LATE_MS = 120;
/** The longest the arrived photo waits for the page to be drawn before the page comes up as it is. */
const PAGE_WAIT_MS = 400;
/** The end of a wait, not a movement: as short as a frame. */
const WAIT_ENDS_MS = 1;
/** An opacity nobody can see, and at which the phone still draws. */
const UNSEEN = 0.001;
/** How tall the photo's fade into its foot is, over the header's last points. */
const FOOT_FADE = 56;
/** How much of a low photo's own foot goes down into the water, as a share of its height: clear of what it shows. */
const INTO_WATER = 0.16;

/** Over everything, the tab bar too: iOS keeps its own window for that; on Android the last view of the app is on top. */
function OverTheApp({ children }: { children: ReactNode }) {
  if (Platform.OS !== 'ios') return children;
  // Without this VoiceOver would find only the layer, which says nothing.
  return <FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}>{children}</FullWindowOverlay>;
}

/**
 * The place behind the wall: the photo whole, from the window's own file, moved and scaled from
 * where the glass shows it to where the trip's header has it, over the colour of the header's
 * water. One copy only: the page below holds the photo and its water already.
 */
function Place({ cardPixelWidth, course, onShown, trip }: Pick<Flight, 'cardPixelWidth' | 'course' | 'trip'> & { onShown: (part: string) => void }) {
  const theme = useAppTheme();
  const { hero, low, screen, to } = course;
  const water = waterColours(theme.color, trip.cover);
  const nearer = useAnimatedStyle(() => {
    const at = photoAt(course, progress.get());
    return { transform: [{ translateX: at.x + at.width / 2 - to.width / 2 }, { translateY: at.y + at.height / 2 - to.height / 2 }, { scale: at.height / to.height }] };
  });
  // In the seat the glass shows the photo to its very foot, so it is whole there.
  const melting = useAnimatedStyle(() => ({ opacity: span(progress.get(), 0, 0.06) }));
  const foot = useAnimatedStyle(() => ({ opacity: span(progress.get(), 0.25, 0.5) }));
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: water.lake }]}>
      <Animated.View style={[styles.corner, { height: to.height, width: to.width }, nearer]}>
        <DestinationCover fade={false} onShown={() => onShown('place')} photo={trip.cover} pixelWidth={cardPixelWidth} priority="high" scrim="none" />
        {low ? <Animated.View style={[styles.corner, { height: to.height * INTO_WATER + 1, top: to.height * (1 - INTO_WATER), width: to.width }, verticalGradient([`${water.lake}00`, water.lake]), melting]} /> : null}
      </Animated.View>
      {/* Below the header the page's own foot carries on; the sheet rises over it. */}
      <Animated.View style={[styles.corner, { height: screen.height - hero + FOOT_FADE, top: hero - FOOT_FADE, width: screen.width }, verticalGradient([`${water.foot}00`, water.foot, water.foot], [0, FOOT_FADE / (screen.height - hero + FOOT_FADE), 1]), foot]} />
    </View>
  );
}

/**
 * The finger on the layer, until the page takes over. Tapped, it never stops: a tap where Back will
 * stand turns the opening round, a tap in the window turns the closing round, at any moment. Only on
 * the button that sent it back, Back or Close, it does not (`closedFrom`): that is the second press
 * of a double one, however late the first was heard of. Held a moment, or moved, it takes the move and goes with the finger. Moved when the move can no longer be taken, it
 * does nothing at all: that is a scroll of Journeys come too soon. As the trip goes home only a
 * finger that rests or pulls down has the move, and gives it back the moment it turns up.
 */
function useLayerTouch({ back, course }: Flight) {
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const downY = useSharedValue(0);
  const lowest = useSharedValue(0);
  const from = useSharedValue(0);
  /** It came down in the window as that stood then: closing, it is smaller by the time the finger lifts. */
  const inWindow = useSharedValue(false);
  const down = useSharedValue(false);
  const dragged = useSharedValue(false);
  /** It has moved, whichever way and whether or not it could take the move, or another finger has joined it: it is no tap any more. */
  const strayed = useSharedValue(false);
  const direction = useSharedValue(0);
  const speed = useSharedValue(0);
  const lastY = useSharedValue(0);
  const lastAt = useSharedValue(0);
  const wait = useSharedValue(0);
  /** Whether it is so far from where it came down that it has moved. `startY` goes with a finger that has the move. */
  const isOff = ({ absoluteX, absoluteY }: { absoluteX: number; absoluteY: number }) => {
    'worklet';
    return Math.hypot(absoluteX - startX.get(), absoluteY - downY.get()) >= TAKES_AFTER;
  };
  const take = (y: number) => {
    'worklet';
    takeHold();
    from.set(progress.get());
    startY.set(y);
  };
  const letGo = () => {
    'worklet';
    if (!down.get()) return;
    down.set(false);
    wait.set(0);
    if (!held.get()) return;
    // A finger that has come to a stop throws nothing.
    const thrown = Date.now() - lastAt.get() < 90 ? pullSpeed(speed.get()) : 0;
    const to = dragged.get() ? landsAt({ crossed: false, direction: direction.get(), from: Math.min(from.get(), 0.999), goal: goal.get(), p: progress.get(), velocity: thrown }) : goal.get();
    sendTo(to, dragged.get() ? thrown : 0);
  };
  return usePanGesture({
    // Never made active: the touches themselves are followed, which iOS sends from the first point.
    manualActivation: true,
    onFinalize: () => {
      'worklet';
      letGo();
      fingerGone();
    },
    onTouchesDown: (event) => {
      'worklet';
      const touch = event.changedTouches[0];
      if (event.numberOfTouches > 1) strayed.set(true);
      if (!touch || event.numberOfTouches > 1) return;
      down.set(true);
      touched.set(true);
      inWindow.set(holds(openingAt(course, progress.get()), touch.absoluteX, touch.absoluteY));
      dragged.set(false);
      strayed.set(false);
      direction.set(0);
      speed.set(0);
      startX.set(touch.absoluteX);
      startY.set(touch.absoluteY);
      downY.set(touch.absoluteY);
      lowest.set(touch.absoluteY);
      lastY.set(touch.absoluteY);
      lastAt.set(Date.now());
      wait.set(0);
      wait.set(
        withDelay(
          TAKES_AFTER_MS,
          withTiming(1, { duration: WAIT_ENDS_MS }, (finished) => {
            if (finished && down.get() && !held.get() && !(goal.get() === 0 && strayed.get())) take(lastY.get());
          })
        )
      );
    },
    onTouchesMove: (event) => {
      'worklet';
      const touch = event.changedTouches[0];
      if (!touch || !down.get() || event.numberOfTouches > 1) return;
      const y = touch.absoluteY;
      if (isOff(touch)) strayed.set(true);
      lowest.set(Math.max(lowest.get(), y));
      if (held.get() && turnsUp(goal.get(), lowest.get(), y)) {
        sendTo(0, 0);
        down.set(false);
        return;
      }
      if (!dragged.get()) {
        const moved = y - startY.get();
        if (Math.abs(moved) < TAKES_AFTER || (goal.get() === 0 && moved < 0)) return;
        dragged.set(true);
        if (held.get()) startY.set(startY.get() + Math.sign(moved) * TAKES_AFTER);
        else take(startY.get() + Math.sign(moved) * TAKES_AFTER);
      }
      const now = Date.now();
      const step = y - lastY.get();
      if (Math.abs(step) >= 1) direction.set(Math.sign(step));
      speed.set((step / Math.max(1, now - lastAt.get())) * 1000);
      lastY.set(y);
      lastAt.set(now);
      pullTo(pulledTo(from.get(), y - startY.get()));
    },
    onTouchesUp: (event) => {
      'worklet';
      if (event.numberOfTouches > 0) return;
      const last = event.changedTouches[0];
      // The phone may lift it somewhere else with no word of a move before.
      if (last && isOff(last)) strayed.set(true);
      const tapped = down.get() && !held.get() && !strayed.get();
      const [x, y] = [startX.get(), startY.get()];
      letGo();
      if (!tapped) return;
      if (goal.get() === 1) {
        if (!holds(back, x, y)) return;
        closedBy.set({ at: Date.now(), place: back });
        sendTo(0);
        return;
      }
      const pressed = closedBy.get()?.place;
      if (inWindow.get() && !(pressed && holds(pressed, x, y))) sendTo(1);
    },
  });
}

/** The layer for one flight: the place, the window in front of it, and the finger's hold on both. */
function Layer({ flight }: { flight: Flight }) {
  const { height, width } = useWindowDimensions();
  const { screen } = flight.course;
  const touch = useLayerTouch(flight);
  // Once the photo has arrived the page comes up over the same picture; should the page not be
  // drawn yet the layer holds the screen, but never for long.
  useAnimatedReaction(
    () => ({ arrived: progress.get() >= ARRIVES_AT, painted: laidOut.get() && heroDrawn.get() }),
    ({ arrived, painted }, before) => {
      if (painted === before?.painted && arrived === before?.arrived) return;
      if (painted && !before?.painted) uncovered.set(arrived ? withTiming(1, { duration: PAGE_LATE_MS }) : 1);
      else if (arrived && !painted) uncovered.set(withDelay(PAGE_WAIT_MS, withTiming(1, { duration: PAGE_LATE_MS })));
    }
  );
  // Until it sets off it is there but too faint to see, so the phone has drawn it once already.
  const least = flight.phase === 'ready' || flight.phase === 'waiting' ? UNSEEN : 0;
  const layer = useAnimatedStyle(() => ({ opacity: least > 0 ? least :  shown.get() * (1 - Math.min(1 - layerOver(progress.get()), uncovered.get())) }));
  // Out of the way of the page's own touches, and of Journeys' once it is back (iOS and Android both leave alone what is off the screen).
  // In between, on iOS, it lies over the window alone.
  const pad = useAnimatedStyle(() => {
    if (windowTakes(flying.get(), away.get(), awake.get(), goal.get())) {
      const { height: tall, width: wide, x, y } = openingAt(flight.course, progress.get());
      return { transform: [{ translateX: x + (wide - screen.width) / 2 }, { translateY: y + (tall - screen.height) / 2 }, { scaleX: wide / screen.width }, { scaleY: tall / screen.height }] };
    }
    return { transform: [{ translateX: layerTakes(away.get(), shown.get(), progress.get(), goal.get()) ? 0 : 3 * screen.width }, { translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }] };
  });

  // Before the tap and at rest in the trip there is nothing for a finger to take.
  const moves = flight.phase === 'out' || flight.phase === 'back' || flight.phase === 'landing';

  // Another size of screen (turned, unfolded, split): the seat is not where it was.
  const same = height === screen.height && width === screen.width;
  useEffect(() => {
    if (!same) clearFlight();
  }, [same]);
  const key = layerKey(flight);
  useEffect(() => () => layerGone(key), [key]);
  const onShown = (part: string) => layerDrawn(part, key);

  return (
    // A plain view, under the app's own gesture root: Android gives a `GestureHandlerRootView` no
    // `pointerEvents`, so one here took every touch on the screen for as long as the layer was ready.
    <View collapsable={false} pointerEvents="box-none" style={StyleSheet.absoluteFill} testID="flight-root">
      <Animated.View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        // Android would otherwise fade each piece by itself, and the photo would show through the wall.
        needsOffscreenAlphaCompositing
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.clip, layer]}
        testID="flight-layer"
      >
        <FlightWindow course={flight.course} onShown={onShown} up={flight.up}>
          <Place cardPixelWidth={flight.cardPixelWidth} course={flight.course} onShown={onShown} trip={flight.trip} />
        </FlightWindow>
      </Animated.View>
      <GestureDetector gesture={touch}>
        <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents={moves ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, pad]} testID="flight-touch" />
      </GestureDetector>
    </View>
  );
}

/** Going through the window: one layer over the whole app, there only while a trip is opened through its window (see `flight.ts`). */
export function FlightOverlay() {
  const flight = useFlight();
  // Its pictures come while the one before it goes home.
  const next = useUpNext();
  useEffect(() => {
    const changes = AppState.addEventListener('change', (next) => {
      if (next === 'background') settleFlight();
    });
    return () => changes.remove();
  }, []);
  if (!flight) return null;
  return (
    <OverTheApp>
      <Layer flight={flight} key={flight.tripId} />
      {next ? <Layer flight={{ ...next, phase: 'ready' }} key={next.tripId} /> : null}
    </OverTheApp>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  corner: { left: 0, position: 'absolute', top: 0 },
});
