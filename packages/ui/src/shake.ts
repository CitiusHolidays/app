import { useCallback } from "react";
import { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from "react-native-reanimated";

import { EASE_IN_OUT } from "./entrances";
import { haptic } from "./haptics";
import { motion } from "./tokens";

/**
 * A field saying no, the way a password field does: it shakes 8, -6, 4 and back to rest, each leg
 * 60 ms ease-in-out (240 ms in all), with the `error` haptic on the first leg's frame. Only the
 * person's own mistake shakes (a mistyped address, a link that is not an invite); anything else
 * just buzzes. Reduced motion: no shake, the haptic still plays and the message still shows.
 * Put `style` on the view around the field and call `shake()` when the input is refused.
 */
export function useShake() {
  const reduced = useReducedMotion();
  const offset = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));
  const shake = useCallback(() => {
    haptic("error");
    if (reduced) return;
    const legs = motion.shake.legs.map((to) => withTiming(to, { duration: motion.shake.legMs, easing: EASE_IN_OUT }));
    offset.set(withSequence(...legs));
  }, [offset, reduced]);
  return { shake, style };
}
