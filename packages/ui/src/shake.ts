import { useCallback } from "react";
import { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated";

import { EASE_IN_OUT } from "./entrances";
import { haptic } from "./haptics";
import { useReducedMotion } from "./reduced-motion";
import { motion } from "./tokens";

export interface ShakeOptions {
  /** How long the shake waits before it starts, in ms: a field scrolled into view first shakes once it is there. */
  delay?: number;
  /** False when the caller played the `error` haptic itself, on the tap, before the field came into view. */
  haptic?: boolean;
}

/**
 * A field saying no, the way a password field does: it shakes 8, -6, 4 and back to rest, each leg
 * 60 ms ease-in-out (240 ms in all), with the `error` haptic on the first leg's frame. Only the
 * person's own mistake shakes (a mistyped address, a link that is not an invite); anything else
 * just buzzes. Reduced motion: no shake, the haptic still plays and the message still shows.
 * Put `style` on the view around the field and call `shake()` when the input is refused; a field
 * brought into view first passes `{ delay, haptic: false }` and buzzes on the tap itself.
 */
export function useShake() {
  const reduced = useReducedMotion();
  const offset = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));
  const shake = useCallback(
    (options?: ShakeOptions) => {
      if (options?.haptic !== false) haptic("error");
      if (reduced) return;
      const legs = motion.shake.legs.map((to) => withTiming(to, { duration: motion.shake.legMs, easing: EASE_IN_OUT }));
      const sequence = withSequence(...legs);
      offset.set(options?.delay ? withDelay(options.delay, sequence) : sequence);
    },
    [offset, reduced]
  );
  return { shake, style };
}
