import { motion, useRiseIn } from '@citius/ui';
import type { ReactNode } from 'react';
import Animated, { Extrapolation, interpolate, type SharedValue, useAnimatedStyle, useReducedMotion } from 'react-native-reanimated';


/** After the photo has landed (a card's flight, or a push), so the words never race the picture. */
const AFTER_PHOTO_MS = 140;
/** How far the page scrolls while one line of the hero leaves; each later line leaves later. */
const LEAVE_SPAN = 140;
const LEAVE_STEP = 36;

/**
 * Board pick 34 (an experiment): the photo holds still while the hero's words stagger in, an 8pt
 * rise 40 ms apart, and stagger out again as the page scrolls up, the top line first. Off, the
 * words are simply there. Opacity and transform only, on the UI thread; reduced motion keeps the
 * fades and drops the travel.
 */
export function StaggerLine({ children, enabled, index, scrollY }: { children: ReactNode; enabled: boolean; index: number; scrollY: SharedValue<number> }) {
  const reduced = useReducedMotion();
  const entering = useRiseIn(index, AFTER_PHOTO_MS);
  const leave = useAnimatedStyle(() => {
    if (!enabled) return {};
    const start = index * LEAVE_STEP;
    const gone = interpolate(scrollY.get(), [start, start + LEAVE_SPAN], [0, 1], Extrapolation.CLAMP);
    return { opacity: 1 - gone, transform: [{ translateY: reduced ? 0 : -gone * motion.rise * 2 }] };
  });
  return (
    <Animated.View entering={enabled ? entering : undefined} style={leave}>
      {children}
    </Animated.View>
  );
}
