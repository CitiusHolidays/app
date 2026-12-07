import { type NativeStackNavigationProp, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import { type SharedValue, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { flightStore, releaseFlight } from '@/components/journeys/flight';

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

/**
 * Back by the button or Android's back while the trip was grown from its card: the card flies
 * home from wherever the photo is now (it drifts at a little over half the scroll speed). Scrolled
 * past it, Journeys simply shows the card again. A drag-back has already said where it let go.
 */
export function useFlyHomeOnClose(enabled: boolean, hero: number, scrollY: SharedValue<number>, tripId: string) {
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, object | undefined>>>();
  const { width } = useWindowDimensions();
  useEffect(() => {
    if (!enabled) return;
    return navigation.addListener('transitionStart', (event) => {
      if (!event.data.closing) return;
      const current = flightStore.get();
      if (current?.tripId !== tripId || current.phase !== 'open') return;
      const y = scrollY.get();
      if (y < hero) releaseFlight(tripId, { height: hero, width, x: 0, y: -Math.max(0, y) * 0.55 }, 0);
    });
  }, [enabled, hero, navigation, scrollY, tripId, width]);
}
