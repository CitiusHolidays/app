import { type NativeStackNavigationProp, useNavigation } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { type SharedValue, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { flightMotion, flightStore, releaseFlight } from '@/components/journeys/flight';
import { closeEventFor } from '@/components/journeys/grown-trip';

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
 * Back by the button or Android's back: the card flies
 * home from wherever the photo is now (it drifts at a little over half the scroll speed). Scrolled
 * past it, the photo in flight is put away and Journeys simply shows the card again. A drag-back
 * has already said where it let go.
 *
 * Android says it as the trip unmounts: the route leaves the navigator's state (and React) the
 * moment back is pressed, before Journeys hears it is focused again (which would put the card
 * straight back), and the trip goes without a native animation, so the photo flies home in its
 * place. iOS says it as the pop starts (see `closeEventFor`).
 */
export function useFlyHomeOnClose(hero: number, scrollY: SharedValue<number>, tripId: string) {
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, object | undefined>>>();
  const { width } = useWindowDimensions();
  const flyHome = useEffectEvent(() => {
    const current = flightStore.get();
    if (current?.tripId !== tripId || current.phase !== 'open') return;
    const y = scrollY.get();
    if (y < hero) releaseFlight(tripId, { height: hero, width, x: 0, y: -Math.max(0, y) * 0.55 }, 0);
    else flightMotion.shown.set(0);
  });
  const onClose = closeEventFor(Platform.OS);
  // Android: the trip unmounting says it.
  useEffect(() => {
    if (onClose !== 'unmount') return;
    return () => flyHome();
  }, [onClose]);
  // iOS: the pop starting says it.
  useEffect(() => {
    if (onClose === 'unmount') return;
    const onTransition = (event: { data: { closing: boolean } }) => {
      if (!event.data.closing) return;
      // Journeys is drawn under the trip again: a page let go to fly home can go (`DragBack`).
      flightMotion.popping.set(true);
      flyHome();
    };
    navigation.addListener('transitionStart', onTransition);
    return () => navigation.removeListener('transitionStart', onTransition);
  }, [navigation, onClose]);
}
