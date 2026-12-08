import { useCallback, useEffect, useMemo } from "react";
import {
  cubicBezier,
  Easing,
  FadeIn,
  FadeInDown,
  FadeInRight,
  FadeOut,
  Keyframe,
  LinearTransition,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  ZoomIn,
} from "react-native-reanimated";

import { haptic } from "./haptics";
import { motion, staggerDelay } from "./tokens";

/**
 * The motion presets both apps share, built once at module scope from the tokens. Everything
 * moves with transform and opacity only, on the UI thread; reduced motion keeps the fades and
 * drops the travel. Apps take their curves from here and never build a bezier of their own.
 */

/** Strong ease-out: anything arriving, leaving or responding to a touch. */
export const EASE_OUT = Easing.bezier(...motion.easeOut);
/** On-screen movement: a surface changing shape, a loop breathing. */
export const EASE_IN_OUT = Easing.bezier(...motion.easeInOut);
/** The iOS sheet curve: a surface opening up (the Journeys card growing into its trip). */
export const EASE_DRAWER = Easing.bezier(...motion.easeDrawer);
/** A small overshoot, for entrances of rare moments only (a success badge). Never on a close. */
export const EASE_POP = Easing.bezier(...motion.easePop);
/** I8 retires this with the seal's move to `usePop`; until then the seal keeps its own overshoot. */
const EASE_SEAL = Easing.bezier(...motion.shipped.easeSeal);

/** The same curves for Reanimated CSS animations and transitions (`animationTimingFunction`). */
export const CSS_EASE_OUT = cubicBezier(...motion.easeOut);
export const CSS_EASE_IN_OUT = cubicBezier(...motion.easeInOut);

/** A mark or a small surface appearing in place: opacity only. */
export const FADE_IN = FadeIn.duration(motion.quick).easing(EASE_OUT);

/** Content arriving in place of a placeholder (a trip pack landing). */
export const ARRIVE = FadeIn.duration(motion.fast).easing(EASE_OUT);

/** A line of text swapping in place: it rises 4 pt as it fades in (transitions.dev text swap). */
export const TEXT_SWAP_IN = FadeInDown.duration(motion.quick)
  .easing(EASE_OUT)
  .withInitialValues({ transform: [{ translateY: motion.distance.micro }] });

/** The line it replaces leaving: up 4 pt as it fades, quicker than the arrival. */
export const TEXT_SWAP_OUT = new Keyframe({
  0: { opacity: 1, transform: [{ translateY: 0 }] },
  100: { easing: EASE_OUT, opacity: 0, transform: [{ translateY: -motion.distance.micro }] },
}).duration(motion.swapOut);

/** The next step of a flow taking the place of the last: in from 8 pt to the right (page slide). */
export const STEP_IN = FadeInRight.duration(motion.fast)
  .easing(EASE_OUT)
  .withInitialValues({ transform: [{ translateX: motion.distance.base }] });

/** A notice appearing (open) and leaving (close: faster and quieter than the open). */
export const NOTICE_IN = FadeIn.duration(motion.contentInsert).easing(EASE_OUT);
export const NOTICE_OUT = FadeOut.duration(motion.exit);

/** A row leaving a list: it fades out quickly. */
export const ROW_OUT = FadeOut.duration(motion.colorChange);
/**
 * The rows below a leaving row closing the gap, at once: the space frees while the row fades, and
 * a close is never delayed. It animates layout on every sibling row, so keep it to short lists.
 */
export const CLOSE_UP = LinearTransition.duration(motion.contentInsert).easing(EASE_OUT);

/** A surface on screen changing shape (the status island's morph). */
export const MORPH = LinearTransition.duration(motion.morph).easing(EASE_IN_OUT);

/**
 * The everyone-here seal (I8 replaces it with `usePop`): it zooms in from 0.6 with a strong
 * overshoot, 320 ms.
 */
export const SEAL_IN = ZoomIn.duration(motion.shipped.sealIn)
  .easing(EASE_SEAL)
  .withInitialValues({ transform: [{ scale: motion.shipped.sealFrom }] });

/**
 * The layout animation for the `index`-th item of a short, non-recycled group arriving together
 * (a message screen's lines, a success checklist): an 8 pt rise over 250 ms, delayed by
 * `staggerDelay(index)` (0, 40, 70, 95, 115) after `delay`. Items past the fifth are there from
 * the first frame. Reduced motion: a 150 ms fade, no rise and no stagger. Never on a recycled
 * list row (FlashList, FlatList).
 */
export function useRiseIn(index: number, delay = 0) {
  const reduced = useReducedMotion();
  return useMemo(() => {
    const at = staggerDelay(index);
    if (at === null) return undefined;
    if (reduced) return FadeIn.duration(motion.quick).delay(delay).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
    return FadeInDown.duration(motion.fast)
      .delay(delay + at)
      .easing(EASE_OUT)
      .withInitialValues({ transform: [{ translateY: motion.distance.base }] });
  }, [delay, index, reduced]);
}

/**
 * A rare, earned moment arriving (a success badge, an empty state's mark): it pops from 85% with a
 * slight overshoot. It does not turn: a turn on a circle shows nothing and on a tick reads as a
 * wobble (R6). `rotate` (degrees it starts turned by, settling upright) is there for a mark whose
 * shape makes the turn read; no caller needs it today. The delay runs on the UI thread, so a busy
 * JS thread as data lands never slips it. Reduced motion: it fades in.
 */
export function usePop(delay = 0, duration: number = motion.emphasis, rotate?: number) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(withDelay(delay, withTiming(1, { duration, easing: reduced ? EASE_OUT : EASE_POP })));
  }, [delay, duration, progress, reduced]);
  return useAnimatedStyle(() => {
    const p = progress.get();
    if (reduced) return { opacity: Math.min(1, p) };
    const from = motion.scale.popFrom;
    const scale = from + (1 - from) * p;
    return {
      opacity: Math.min(1, p * 1.6),
      transform: rotate ? [{ scale }, { rotate: `${(1 - p) * rotate}deg` }] : [{ scale }],
    };
  });
}

/**
 * The refusal shake (I21), shared by every form that says no to what was typed: a wrong password,
 * a field left empty. `shake()` plays the `error` haptic and, on the same frame, sends the view
 * through the `motion.shake` legs (8, -6, 4, 0 pt, 60 ms each, ease-in-out: 240 ms in all), the
 * way a password field says no. Spread `style` on the view that holds the field(s) at fault.
 * Reduced motion: no shake; the haptic stays, and the form's message says what is wrong.
 */
export function useShake() {
  const reduced = useReducedMotion();
  const x = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const shake = useCallback(() => {
    haptic("error");
    if (reduced) return;
    const legs = motion.shake.legs.map((to) => withTiming(to, { duration: motion.shake.legMs, easing: EASE_IN_OUT }));
    x.set(withSequence(...legs));
  }, [reduced, x]);
  return { shake, style };
}
