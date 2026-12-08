import type { DestinationPhoto } from '@citius/backend/customer';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { DestinationCover } from '@/components/destination-cover';
import { EASE_OUT } from '@/components/motion';

/** The photo's arrival from the Journeys card: short, so the header is still before a tap lands. */
const PHOTO_SETTLE_MS = 280;

/**
 * The trip's photo behind its hero. It stays pinned and stretches when pulled down (iOS), and
 * drifts at half speed as the page scrolls up, so the sheet slides over it. Opened by a push it
 * arrives a touch closer and settles back (once); grown from its card (`held`) it is already in
 * place. Transform only, on the UI thread; reduced motion holds it still.
 */
export function HeroPhoto({
  height,
  heldPixelWidth,
  photo,
  scrim,
  scrollY,
}: {
  height: number;
  heldPixelWidth?: number;
  photo: DestinationPhoto | null;
  scrim: 'full' | 'top';
  scrollY: SharedValue<number>;
}) {
  const reduced = useReducedMotion();
  const settle = useSharedValue(reduced || heldPixelWidth ? 0 : 1);
  useEffect(() => {
    settle.set(withTiming(0, { duration: PHOTO_SETTLE_MS, easing: EASE_OUT }));
  }, [settle]);
  const style = useAnimatedStyle(() => {
    if (reduced) return { transform: [] };
    const y = scrollY.get();
    const arrive = 1 + settle.get() * 0.06;
    if (y < 0) return { transform: [{ translateY: y / 2 }, { scale: (1 - y / height) * arrive }] };
    return { transform: [{ translateY: Math.min(y, height) * 0.45 }, { scale: arrive }] };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <DestinationCover holdPixelWidth={heldPixelWidth} photo={photo} priority="high" scrim={scrim} />
    </Animated.View>
  );
}
