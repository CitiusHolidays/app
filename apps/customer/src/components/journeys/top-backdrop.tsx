import { useAppTheme } from '@citius/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Extrapolation, interpolate, type SharedValue, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { setPhotoUnderStatusBar } from './status-bar';

/** How far below the status bar the backdrop fades out, so cards slide under a soft edge, not a line. */
const FADE = 16;

/** The ground colour with no alpha, for the gradient's clear end (a plain `transparent` greys the fade on Android). */
function clearOf(colour: string) {
  return /^#[0-9a-f]{6}$/i.test(colour) ? `${colour}00` : 'transparent';
}

/**
 * Journeys' scroll, on the UI thread: its position for the status-bar backdrop and, in the cover
 * layout (`photoEdge`: where the cover's paper lip reaches the status bar), whether the photo is
 * still under the status bar, which turns its icons light. React hears only when that edge is
 * crossed, and again on focus, so coming back to a scrolled list keeps the right icons.
 */
export function useJourneysScroll(photoEdge: number | null) {
  const scrollY = useSharedValue(0);
  const under = useSharedValue(photoEdge !== null);
  const onScroll = useAnimatedScrollHandler(
    (event) => {
      const y = event.contentOffset.y;
      scrollY.set(y);
      if (photoEdge === null) return;
      const next = y < photoEdge;
      if (next !== under.get()) {
        under.set(next);
        scheduleOnRN(setPhotoUnderStatusBar, next);
      }
    },
    [photoEdge]
  );
  useFocusEffect(
    useCallback(() => {
      const next = photoEdge !== null && scrollY.get() < photoEdge;
      under.set(next);
      setPhotoUnderStatusBar(next);
      return () => setPhotoUnderStatusBar(false);
    }, [photoEdge, scrollY, under])
  );
  return { onScroll, scrollY };
}

/**
 * The status bar's backdrop on Journeys, the way the trip's collapsed bar does it: the ground,
 * solid under the clock and icons and fading out just below them, faded in (scroll-linked, on the
 * UI thread) as the content reaches the status bar, between `from` and `to` of the list's scroll.
 * It is the ground of the scheme, so the status icons that suit the ground (dark on paper, light
 * in dark mode) read on it; over the cover's photo it stays clear and the icons are light. The
 * trip page passes the photo's own base (`colour`), a night band that keeps the icons light.
 */
export function StatusBarBackdrop({ colour, from, scrollY, to }: { colour?: string; from: number; scrollY: SharedValue<number>; to: number }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const ground = colour ?? theme.color.ground;
  const height = insets.top + FADE;
  const shown = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.get(), [from, to], [0, 1], Extrapolation.CLAMP) }));
  return (
    <Animated.View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[styles.backdrop, { height }, shown]}>
      <LinearGradient
        colors={[ground, ground, clearOf(ground)]}
        locations={[0, insets.top / height, 1]}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: { left: 0, position: 'absolute', right: 0, top: 0 },
});
