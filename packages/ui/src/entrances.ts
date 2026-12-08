import { useEffect, useMemo } from "react";
import { Easing, FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import { motion } from "./tokens";

/**
 * Entrances both apps share. Everything moves with transform and opacity only, on the UI thread;
 * reduced motion keeps the fades and drops the travel.
 */
const EASE_OUT = Easing.bezier(...motion.easeOut);
/** A small overshoot, for entrances of rare moments only (a success badge). Never on a close. */
const EASE_POP = Easing.bezier(...motion.easePop);

/** A mark or a small surface appearing in place: opacity only. */
export const FADE_IN = FadeIn.duration(motion.quick).easing(EASE_OUT);

/** Content arriving in place of a placeholder. */
export const ARRIVE = FadeIn.duration(220).easing(EASE_OUT);

/**
 * The layout animation for the `index`-th item of a short, non-recycled group arriving together
 * (a message screen's lines, a success checklist): an 8pt blurless rise, staggered 40ms.
 * Reanimated skips it under reduced motion.
 */
export function useRiseIn(index: number, delay = 0) {
  return useMemo(
    () =>
      FadeInDown.duration(320)
        .delay(delay + index * motion.stagger)
        .easing(EASE_OUT)
        .withInitialValues({ transform: [{ translateY: motion.rise }] }),
    [delay, index],
  );
}

/**
 * A rare, earned moment arriving (a success badge, an empty state's mark): it pops from 85% with a
 * slight overshoot and turns upright. Reduced motion: it fades in.
 */
export function usePop(delay = 0, duration: number = motion.emphasis) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  useEffect(() => {
    const timer = setTimeout(() => {
      progress.set(withTiming(1, { duration, easing: reduced ? EASE_OUT : EASE_POP }));
    }, delay);
    return () => clearTimeout(timer);
  }, [delay, duration, progress, reduced]);
  return useAnimatedStyle(() => {
    const p = progress.get();
    if (reduced) return { opacity: Math.min(1, p) };
    return {
      opacity: Math.min(1, p * 1.6),
      transform: [{ scale: 0.85 + 0.15 * p }, { rotate: `${(1 - p) * -14}deg` }],
    };
  });
}
