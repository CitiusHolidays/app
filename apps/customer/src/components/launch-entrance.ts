import { EASE_OUT, motion, staggerDelay } from '@citius/ui';
import { useEffect } from 'react';
import { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { useLaunchShown } from './launch-curtain';

/**
 * A first screen's entrance, held while the launch screen covers it and started as the launch
 * screen leaves (or at once, when the screen opens later): the `index`-th part rises `distance`
 * points over 250 ms, `staggerDelay(index)` after the cue (0, 40, 70…). Reduced motion: a 150 ms
 * fade, no rise and no stagger. The part is laid out (and can be tapped) from the first frame.
 */
export function useLaunchEntrance(index: number, distance: number) {
  const shown = useLaunchShown();
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  useEffect(() => {
    if (!shown) return;
    progress.set(
      reduced
        ? withTiming(1, { duration: motion.quick, easing: EASE_OUT })
        : withDelay(staggerDelay(index) ?? 0, withTiming(1, { duration: motion.fast, easing: EASE_OUT }))
    );
  }, [index, progress, reduced, shown]);
  return useAnimatedStyle(() => {
    const p = progress.get();
    return { opacity: p, transform: [{ translateY: reduced ? 0 : (1 - p) * distance }] };
  });
}
