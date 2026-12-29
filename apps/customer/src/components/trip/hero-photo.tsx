import { EASE_OUT, useReducedMotion } from '@citius/ui';
import type { DestinationPhoto } from '@citius/backend/customer';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { DestinationCover } from '@/components/destination-cover';
import { flightMotion } from '@/components/journeys/flight';
import type { Size } from '@/features/trips/cover';

/** The hero's photo is on screen: the trip page waits for it before coming up over the photo in flight. */
function heroDrawn() {
  flightMotion.heroDrawn.set(true);
}

/** The photo's arrival from the Journeys card: short, so the header is still before a tap lands. */
const PHOTO_SETTLE_MS = 280;

/**
 * The trip's photo behind its hero (and Me's cover). It stays pinned and stretches when pulled down (iOS), and
 * drifts at half speed as the page scrolls up, so the sheet slides over it. Opened by a push (a
 * link, a cold start) it arrives a touch closer and settles back (once); grown from its card
 * (`held`) it is already in place, as the grow has just moved it, so it never settles a second
 * time (decided as it mounts). Grown from its card, it says when its photo is first drawn
 * (`flightMotion.heroDrawn`). Transform only, on the UI thread; reduced motion holds it still.
 */
export function HeroPhoto({
  fallback,
  height,
  heldPixelWidth,
  photo,
  header,
  scrollY,
  shaded = false,
}: {
  /** A bundled photo for a hero with no destination photo (Me with no trip); see `DestinationCover`. */
  fallback?: number;
  height: number;
  heldPixelWidth?: number;
  photo: DestinationPhoto | null;
  /** The trip's header, by its size: the photo keeps clear of the words (`headerFrame`), which bring their own shade. */
  header?: Size;
  scrollY: SharedValue<number>;
  /** The screen draws its own shade over the photo (Me). */
  shaded?: boolean;
}) {
  const reduced = useReducedMotion();
  const held = heldPixelWidth !== undefined;
  const [settles] = useState(!reduced && !held);
  const settle = useSharedValue(settles ? 1 : 0);
  useEffect(() => {
    if (settles) settle.set(withTiming(0, { duration: PHOTO_SETTLE_MS, easing: EASE_OUT }));
  }, [settle, settles]);
  const style = useAnimatedStyle(() => {
    if (reduced) return { transform: [] };
    const y = scrollY.get();
    const arrive = 1 + settle.get() * 0.06;
    if (y < 0) return { transform: [{ translateY: y / 2 }, { scale: (1 - y / height) * arrive }] };
    return { transform: [{ translateY: Math.min(y, height) * 0.45 }, { scale: arrive }] };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <DestinationCover fallback={fallback} header={header} holdPixelWidth={heldPixelWidth} onShown={held ? heroDrawn : undefined} photo={photo} priority="high" scrim={header || shaded ? 'none' : 'top'} />
    </Animated.View>
  );
}
