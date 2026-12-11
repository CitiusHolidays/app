import type { DestinationPhoto } from '@citius/backend/customer';
import { EASE_DRAWER, motion, useAppTheme, useReducedMotion } from '@citius/ui';
import { router, useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useEffect } from 'react';
import { Platform, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle, useDerivedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { CoverScrim, DestinationCover } from '@/components/destination-cover';
import { heroHeight } from '@/components/trip/hero-size';

import { COPY_WAIT_MS, flightDistance, GROW_MS, pushAtMs } from './grown-trip';
import { type Flight, flightMotion, flightStore, hiddenTrip, type Rect, useFlight, useFlightPrime } from './flight';
import { cornerClips, coverRect, fillRect, lerpRect } from './flight-geometry';

/** Which photo the copy in flight is: the trip, its photo, and the file's pixel width. */
function copyKey(tripId: string, photo: DestinationPhoto | null, pixelWidth: number) {
  return `${tripId}:${photo?.path ?? 'poster'}:${pixelWidth}`;
}

/**
 * The copy whose sharp photo is on screen (unseen until the grow starts), and the grow waiting for
 * it. A copy with no photo (the drawn poster) has nothing to wait for.
 */
const copy: { drawn: string | null; waiting: (() => void) | null } = { drawn: null, waiting: null };

function copyDrawn(key: string) {
  copy.drawn = key;
  const start = copy.waiting;
  copy.waiting = null;
  start?.();
}

/**
 * The grow's pending timers: waiting for the copy, and iOS's push. They belong to the flight, not
 * to one render of the overlay (Android's push turns the flight to `open` at once, and the grow
 * must still start), so a new flight or the overlay going away clears them.
 */
const growTimers = new Set<ReturnType<typeof setTimeout>>();

function clearGrowTimers() {
  for (const timer of growTimers) clearTimeout(timer);
  growTimers.clear();
  copy.waiting = null;
}

function later(ms: number, run: () => void) {
  const timer = setTimeout(() => {
    growTimers.delete(timer);
    run();
  }, ms);
  growTimers.add(timer);
}

function arrive(tripId: string) {
  const flight = flightStore.get();
  if (flight?.tripId !== tripId || flight.phase !== 'out') return;
  flightStore.set({ ...flight, phase: 'open' });
  router.push({ params: { id: tripId }, pathname: '/trip/[id]' });
}

const { from, homeward, progress, shown, to } = flightMotion;

function land() {
  homeward.set(false);
  hiddenTrip.set('');
  flightStore.set(null);
}

type Size = { height: number; width: number };

/**
 * One of the four rounded clips the photo shows through (see `flight-geometry.ts`): moved so its
 * `corner` sits on that corner of the photo's rect, with its content moved back by as much, so
 * only the clip moves. Translation only, at a fixed radius.
 */
function CornerClip({ children, corner, frame, radius, rect }: { children: ReactNode; corner: 0 | 1 | 2 | 3; frame: Size; radius: number; rect: SharedValue<Rect> }) {
  const clip = useAnimatedStyle(() => {
    const offset = cornerClips(rect.get(), frame)[corner];
    return { transform: [{ translateX: offset.x }, { translateY: offset.y }] };
  });
  const back = useAnimatedStyle(() => {
    const offset = cornerClips(rect.get(), frame)[corner];
    return { transform: [{ translateX: -offset.x }, { translateY: -offset.y }] };
  });
  return (
    <Animated.View style={[styles.layer, styles.clip, { borderRadius: radius, height: frame.height, width: frame.width }, clip]}>
      <Animated.View style={[styles.layer, { height: frame.height, width: frame.width }, back]}>{children}</Animated.View>
    </Animated.View>
  );
}

/**
 * The card's photo in flight, drawn over Journeys (see `flight.ts`). The copy is laid out at the
 * hero's full size and moved and scaled to wherever it is, the same both ways so it never
 * stretches, only crops. The card's own darkening fades as the hero's comes up. Its corners stay
 * round the whole way, whatever the shape in between: the window it shows through is four fixed
 * rounded clips that only move (`flight-geometry.ts`). Out: 380 ms on the iOS sheet curve; on
 * Android the trip is pushed at once and comes up as the photo lands, on iOS it is pushed just
 * before and fades in over an identical photo (`grown-trip.ts`). Back: a spring from where the
 * trip was let go, carrying the finger's speed, into the card's slot (under reduced motion,
 * should a trip that flew in be closed, the card simply shows again). The photo is mounted,
 * unseen, when the card is pressed (`primeStore`), from the card's own file, so it is there from
 * the flight's first frame instead of a blank rounded block.
 */
export function FlightOverlay() {
  const theme = useAppTheme();
  const { height: screenHeight, width } = useWindowDimensions();
  const target = heroHeight(screenHeight);
  const flight = useFlight();
  const prime = useFlightPrime();
  const reduced = useReducedMotion();

  const shownSubject = flight ?? prime;
  const subjectKey = shownSubject ? copyKey(shownSubject.tripId, shownSubject.photo, shownSubject.cardPixelWidth) : null;
  // A copy showing another photo (or none) has drawn nothing for this one: the next grow waits.
  // Declared before the flight's effect, so a flight starting on a new photo never reads a stale key.
  useEffect(() => {
    if (copy.drawn !== subjectKey) copy.drawn = null;
  }, [subjectKey]);

  const phase = flight?.phase;
  const tripId = flight?.tripId;
  useEffect(() => {
    const current = flightStore.get();
    if (!current || current.tripId !== tripId) return;
    if (phase === 'out') {
      from.set(current.card);
      to.set({ height: target, width, x: 0, y: 0 });
      progress.set(0);
      homeward.set(false);
      flightMotion.heroDrawn.set(false);
      clearGrowTimers();
      // The card hides and the copy takes its place only once the copy's sharp photo is drawn, so
      // the photo never flies as its BlurHash or preview out of a sharp card. Android pushes the
      // trip at once all the same, so it is laid out by the time the photo lands.
      const hero = { height: target, width, x: 0, y: 0 };
      // When the trip is pushed into the grow: sooner the less the photo has to fly (`pushAtMs`).
      const pushAt = pushAtMs(Platform.OS, flightDistance(current.card, hero));
      const grow = () => {
        // The copy can be drawn (or its wait run out) after the flight was turned back or replaced.
        const now = flightStore.get();
        if (now?.tripId !== current.tripId || now.phase === 'back') return;
        shown.set(1);
        hiddenTrip.set(current.tripId);
        progress.set(withTiming(1, { duration: GROW_MS, easing: EASE_DRAWER }));
        if (pushAt > 0) later(pushAt, () => arrive(current.tripId));
        else if (Platform.OS !== 'android') arrive(current.tripId);
      };
      if (!current.photo || copy.drawn === copyKey(current.tripId, current.photo, current.cardPixelWidth)) grow();
      else {
        copy.waiting = grow;
        later(COPY_WAIT_MS, () => copyDrawn(copy.drawn ?? ''));
      }
      if (Platform.OS === 'android') arrive(current.tripId);
      return;
    }
    if (phase === 'back' && current.release && reduced) {
      // Reduced motion: no flight home; the trip has faded and the card is back in its slot.
      shown.set(0);
      land();
      return;
    }
    if (phase === 'back' && current.release) {
      const { rect, velocityY } = current.release;
      const distance = Math.max(1, Math.abs(rect.y + rect.height / 2 - (current.card.y + current.card.height / 2)));
      from.set(current.card);
      to.set(rect);
      progress.set(1);
      shown.set(1);
      homeward.set(true);
      hiddenTrip.set(current.tripId);
      progress.set(
        withSpring(0, { ...motion.spring.release, overshootClamping: true, velocity: -Math.abs(velocityY) / distance }, (finished) => {
          if (finished) {
            // The card shows again in the frame the photo goes, not a JS round trip later.
            shown.set(0);
            homeward.set(false);
            hiddenTrip.set('');
            scheduleOnRN(land);
          }
        })
      );
    }
  }, [phase, reduced, target, tripId, width]);

  useEffect(
    () => () => {
      clearGrowTimers();
      copy.drawn = null;
    },
    []
  );

  // Back on Journeys with a flight that never reported its way back (a link replaced the trip):
  // put the card back at once.
  useFocusEffect(
    useCallback(() => {
      const current: Flight | null = flightStore.get();
      if (current?.phase === 'open') {
        shown.set(0);
        land();
      }
    }, [])
  );

  const frame = { height: target, width };
  const rect = useDerivedValue(() => lerpRect(from.get(), to.get(), progress.get()));
  const visible = useAnimatedStyle(() => ({ opacity: shown.get() }));
  const photo = useAnimatedStyle(() => {
    const cover = coverRect(rect.get(), frame);
    return { transform: [{ translateX: cover.translateX }, { translateY: cover.translateY }, { scale: cover.scale }] };
  });
  const darkening = useAnimatedStyle(() => {
    const fill = fillRect(rect.get(), frame);
    return { transform: [{ translateX: fill.translateX }, { translateY: fill.translateY }, { scaleX: fill.scaleX }, { scaleY: fill.scaleY }] };
  });
  const cardScrim = useAnimatedStyle(() => ({ opacity: 1 - progress.get() }));
  const heroScrim = useAnimatedStyle(() => ({ opacity: progress.get() }));

  // The photo in flight, else the pressed card's photo waiting unseen (same file, so it stays
  // mounted, already decoded, when the flight starts).
  if (!shownSubject || !subjectKey) return null;
  const subject = { photo: shownSubject.photo, pixelWidth: shownSubject.cardPixelWidth, tripId: shownSubject.tripId };
  const key = subjectKey;
  const radius = theme.radius.hero;
  return (
    <Animated.View
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.layer, { height: screenHeight, width }, visible]}
    >
      <CornerClip corner={0} frame={frame} radius={radius} rect={rect}>
        <CornerClip corner={1} frame={frame} radius={radius} rect={rect}>
          <CornerClip corner={2} frame={frame} radius={radius} rect={rect}>
            <CornerClip corner={3} frame={frame} radius={radius} rect={rect}>
              <Animated.View style={[styles.layer, { backgroundColor: theme.color.photoBase, height: target, width }, photo]}>
                <DestinationCover
                  fade={false}
                  onShown={() => copyDrawn(key)}
                  photo={subject.photo}
                  pixelWidth={subject.pixelWidth}
                  priority="high"
                  scrim="none"
                />
              </Animated.View>
              <Animated.View style={[styles.layer, { height: target, width }, darkening]}>
                <Animated.View style={[StyleSheet.absoluteFill, cardScrim]}>
                  <CoverScrim kind="bottom" />
                </Animated.View>
                <Animated.View style={[StyleSheet.absoluteFill, heroScrim]}>
                  <CoverScrim kind="top" />
                </Animated.View>
              </Animated.View>
            </CornerClip>
          </CornerClip>
        </CornerClip>
      </CornerClip>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  layer: { left: 0, position: 'absolute', top: 0 },
});
