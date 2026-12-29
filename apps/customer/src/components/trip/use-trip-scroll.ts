import { useIsFocused, useNavigation, usePreventRemove } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { type SharedValue, useAnimatedScrollHandler, useAnimatedStyle, useDerivedValue, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { clearFlight, flightMotion, makeWay, pageGone, pageHere, turnFlight, useFlightPhase } from '@/components/journeys/flight';
import { ARRIVES_AT, eased } from '@/components/journeys/flight-geometry';

const { progress } = flightMotion;

/**
 * The trip page's scroll: its position for the hero, the bar and the actions, and whether the
 * sheet has reached the status bar (light icons over the photo, the scheme's once the sheet is
 * under them). The position is read on the UI thread; React only hears when the edge is crossed.
 */
export function useTripScroll() {
  const [onSheet, setOnSheet] = useState(false);
  const sheetTop = useSharedValue(0);
  const sheetUnderBar = useSharedValue(false);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.set(event.contentOffset.y);
    const top = sheetTop.get();
    const next = top > 0 && event.contentOffset.y >= top;
    if (next !== sheetUnderBar.get()) {
      sheetUnderBar.set(next);
      scheduleOnRN(setOnSheet, next);
    }
  });
  return { onScroll, onSheet, scrollY, sheetTop };
}

/** The trip page's own route. */
const TRIP = 'trip/[id]/index';

/**
 * The way back of a trip opened through its window: Back, by the button or the phone's own, runs the
 * opening backwards instead of closing the page, from wherever it is; the page closes under the
 * layer once it has come to rest in the seat. It closes itself and nothing else: a page opened on
 * top of it in the meantime (a reminder, a link) stays, and the layer makes way for it at once.
 * Anything else that takes the page away (a link in its place, signing out) goes ahead at once.
 * A link to this very trip finds its page still there and only gives its route the same parameters
 * anew, which `useRoute` does not tell: on its way back, it goes in again.
 */
export function useWayBack(tripId: string) {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const phase = useFlightPhase(tripId);
  usePreventRemove(phase === 'out' || phase === 'open' || phase === 'back', ({ data, repeat }) => {
    if (data.action.type === 'GO_BACK' || data.action.type === 'POP') {
      turnFlight(0);
      return;
    }
    clearFlight();
    repeat();
  });
  // A page opened some other way while the last one lands is not the one that is landing.
  const [flew] = useState(phase !== null && phase !== 'landing');
  const landing = flew && phase === 'landing';
  useEffect(() => {
    // Aimed at the stack it is in, the pop takes this page out from wherever it is, not the top one.
    if (landing) navigation.dispatch({ payload: { count: 1 }, target: navigation.getState()?.key, type: 'POP' });
  }, [landing, navigation]);
  const passed = phase === 'back' && !focused;
  useEffect(() => {
    if (passed) makeWay(true);
  }, [passed]);
  useEffect(() => {
    if (!flew) return;
    const asked = () => navigation.getState()?.routes.findLast(({ name, params }) => name === TRIP && (params as { id?: string } | undefined)?.id === tripId)?.params;
    let last = asked();
    const heard = () => {
      const now = asked();
      if (!now || now === last) return;
      last = now;
      turnFlight(1);
    };
    navigation.addListener('state', heard);
    return () => navigation.removeListener('state', heard);
  }, [flew, navigation, tripId]);
  useEffect(() => {
    if (!flew) return;
    pageHere(tripId);
    return () => pageGone(tripId, Platform.OS === 'android' ? 'android' : 'ios');
  }, [flew, tripId]);
}

/**
 * The scroll as the page draws it. A trip opened through its window and closed from further down
 * glides back to its top on the way out, so its photo is where the layer takes it up.
 */
export function useGlidingScroll(flown: boolean, scrollY: SharedValue<number>) {
  const seen = useDerivedValue(() => (flown ? scrollY.get() * eased(progress.get(), ARRIVES_AT, 1) : scrollY.get()));
  const glide = useAnimatedStyle(() => ({ transform: [{ translateY: flown ? scrollY.get() * (1 - eased(progress.get(), ARRIVES_AT, 1)) : 0 }] }));
  return { glide, seen };
}
