import { useAppTheme, useReducedTransparency } from '@citius/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import { useCallback, useId } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Extrapolation, interpolate, type SharedValue, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { VEIL_FADE, type VeilStops } from '@/components/status-veil';

import { releasePhotoUnderStatusBar, setPhotoUnderStatusBar } from './status-bar';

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
  const owner = useId();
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
        scheduleOnRN(setPhotoUnderStatusBar, next, owner);
      }
    },
    [owner, photoEdge]
  );
  useFocusEffect(
    useCallback(() => {
      const next = photoEdge !== null && scrollY.get() < photoEdge;
      under.set(next);
      setPhotoUnderStatusBar(next, owner);
      return () => releasePhotoUnderStatusBar(owner);
    }, [owner, photoEdge, scrollY, under])
  );
  return { onScroll, scrollY };
}

/** A plain scroll's position, on the UI thread, for a status-bar backdrop. */
export function useScrollY() {
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.set(event.contentOffset.y);
  });
  return { onScroll, scrollY };
}

/**
 * The status bar's backdrop, the way the trip's collapsed bar does it: the ground, solid under the
 * clock and icons and fading out just below them, its opacity following the scroll (`stops`, on
 * the UI thread; see `status-veil.ts`) so it is in as the content reaches the status bar. It is the
 * ground of the scheme, so the status icons that suit the ground (dark on paper, light in dark
 * mode) read on it; over a photo it stays clear and the icons are light. Over a photo that scrolls
 * up, the photo's own base (`colour`) makes a night band that keeps the icons light.
 *
 * Under Reduce Transparency (A1) the veil is solid: no fading edge, and it is either in or out,
 * switching halfway through its range rather than passing through see-through.
 */
export function StatusBarBackdrop({ colour, scrollY, stops }: { colour?: string; scrollY: SharedValue<number>; stops: VeilStops }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const solid = useReducedTransparency();
  const ground = colour ?? theme.color.ground;
  const height = insets.top + VEIL_FADE;
  const { input, output } = stops;
  const shown = useAnimatedStyle(() => {
    const opacity = interpolate(scrollY.get(), input, output, Extrapolation.CLAMP);
    return { opacity: solid ? (opacity < 0.5 ? 0 : 1) : opacity };
  });
  return (
    <Animated.View
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.backdrop, { height }, solid ? { backgroundColor: ground } : null, shown]}
    >
      {solid ? null : (
        <LinearGradient
          colors={[ground, ground, clearOf(ground)]}
          locations={[0, insets.top / height, 1]}
          style={StyleSheet.absoluteFill}
        />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: { left: 0, position: 'absolute', right: 0, top: 0 },
});
