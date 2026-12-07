import { motion, useAppTheme } from '@citius/ui';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { CoverScrim, DestinationCover } from '@/components/destination-cover';
import { heroHeight } from '@/components/trip/hero-size';

import { type Flight, flightStore, hiddenTrip, type Rect, useFlight } from './flight';

/** The iOS sheet curve: the card is a surface opening up. */
const EASE_SHEET = Easing.bezier(...motion.easeDrawer);
/** As long as the platform's own push, so opening a trip never feels slower than before. */
const GROW_MS = 380;

function arrive(tripId: string) {
  const flight = flightStore.get();
  if (flight?.tripId !== tripId) return;
  flightStore.set({ ...flight, phase: 'open' });
  router.push({ params: { id: tripId }, pathname: '/trip/[id]' });
}

function land() {
  hiddenTrip.set('');
  flightStore.set(null);
}

/** Where the photo is at progress `t` between `a` (0) and `b` (1). */
function lerpRect(a: Rect, b: Rect, t: number): Rect {
  'worklet';
  return { height: a.height + (b.height - a.height) * t, width: a.width + (b.width - a.width) * t, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/**
 * The card's photo in flight, drawn over Journeys (see `flight.ts`). The copy is laid out at the
 * hero's full size and transformed down to wherever it is: scale and translate on the outside,
 * an opposite scale on the photo inside so it never stretches, only crops. The card's own
 * darkening fades as the hero's comes up. Out: 380 ms on the iOS sheet curve, then the trip is
 * pushed (it fades in over an identical photo). Back: a spring from where the trip was let go,
 * carrying the finger's speed, into the card's slot.
 */
export function FlightOverlay({ hero }: { hero: 'A' | 'B' }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { height: screenHeight, width } = useWindowDimensions();
  const target = heroHeight(hero, screenHeight, insets.top);
  const flight = useFlight();
  const from = useSharedValue<Rect>({ height: 0, width: 0, x: 0, y: 0 });
  const to = useSharedValue<Rect>({ height: target, width, x: 0, y: 0 });
  const progress = useSharedValue(0);
  const shown = useSharedValue(0);

  const phase = flight?.phase;
  const tripId = flight?.tripId;
  useEffect(() => {
    const current = flightStore.get();
    if (!current || current.tripId !== tripId) return;
    if (phase === 'out') {
      from.set(current.card);
      to.set({ height: target, width, x: 0, y: 0 });
      progress.set(0);
      shown.set(1);
      hiddenTrip.set(current.tripId);
      progress.set(
        withTiming(1, { duration: GROW_MS, easing: EASE_SHEET }, (finished) => {
          if (finished) scheduleOnRN(arrive, current.tripId);
        })
      );
    }
    if (phase === 'back' && current.release) {
      const { rect, velocityY } = current.release;
      const distance = Math.max(1, Math.abs(rect.y + rect.height / 2 - (current.card.y + current.card.height / 2)));
      from.set(current.card);
      to.set(rect);
      progress.set(1);
      shown.set(1);
      hiddenTrip.set(current.tripId);
      progress.set(
        withSpring(0, { ...motion.spring.release, overshootClamping: true, velocity: -Math.abs(velocityY) / distance }, (finished) => {
          if (finished) {
            shown.set(0);
            scheduleOnRN(land);
          }
        })
      );
    }
  }, [from, phase, progress, shown, target, to, tripId, width]);

  // Back on Journeys with a flight that never reported its way back (a link replaced the trip):
  // put the card back at once.
  useFocusEffect(
    useCallback(() => {
      const current: Flight | null = flightStore.get();
      if (current?.phase === 'open') {
        shown.set(0);
        land();
      }
    }, [shown])
  );

  const outer = useAnimatedStyle(() => {
    const rect = lerpRect(from.get(), to.get(), progress.get());
    return {
      opacity: shown.get(),
      transform: [
        { translateX: rect.x + rect.width / 2 - width / 2 },
        { translateY: rect.y + rect.height / 2 - target / 2 },
        { scaleX: rect.width / width },
        { scaleY: rect.height / target },
      ],
    };
  });
  const inner = useAnimatedStyle(() => {
    const rect = lerpRect(from.get(), to.get(), progress.get());
    const sx = Math.max(0.01, rect.width / width);
    const sy = Math.max(0.01, rect.height / target);
    const uniform = Math.max(sx, sy);
    return { transform: [{ scaleX: uniform / sx }, { scaleY: uniform / sy }] };
  });
  const cardScrim = useAnimatedStyle(() => ({ opacity: 1 - progress.get() }));
  const heroScrim = useAnimatedStyle(() => ({ opacity: progress.get() }));

  if (!flight) return null;
  return (
    <Animated.View
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.flight, { backgroundColor: theme.color.photoBase, borderRadius: theme.radius.hero, height: target, width }, outer]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, inner]}>
        <DestinationCover photo={flight.photo} pixelWidth={flight.cardPixelWidth} priority="high" scrim="none" />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, cardScrim]}>
        <CoverScrim kind="bottom" />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, heroScrim]}>
        <CoverScrim kind={hero === 'A' ? 'top' : 'full'} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flight: { left: 0, overflow: 'hidden', position: 'absolute', top: 0 },
});
