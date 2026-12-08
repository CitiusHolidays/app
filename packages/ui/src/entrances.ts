import { useEffect, useMemo } from "react";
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
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";

import { useReducedMotion } from "./reduced-motion";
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
/** Content sliding a long way on screen to make room: no frame much faster than the rest. */
export const EASE_SLIDE = Easing.bezier(...motion.easeSlide);
/** The iOS sheet curve: a surface opening up (the Journeys card growing into its trip). */
export const EASE_DRAWER = Easing.bezier(...motion.easeDrawer);
/** A small overshoot, for entrances of rare moments only (a success badge). Never on a close. */
export const EASE_POP = Easing.bezier(...motion.easePop);

/** The same curves for Reanimated CSS animations and transitions (`animationTimingFunction`). */
export const CSS_EASE_OUT = cubicBezier(...motion.easeOut);
export const CSS_EASE_IN_OUT = cubicBezier(...motion.easeInOut);

/**
 * A mark or a small surface appearing in place (a row brought back by Undo): opacity only, so it
 * plays under reduced motion too.
 */
export const FADE_IN = FadeIn.duration(motion.quick).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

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

/**
 * A surface arriving whole (an invite's pass, an empty state's rings): it fades in and settles from
 * 96% over 250 ms, delayed by `staggerDelay(index)` (0, 40, 70, 95, 115) when several arrive
 * together; past the fifth it is simply there. Reduced motion: a 150 ms fade, no scale and no
 * stagger. Never on a recycled list row.
 */
export function useSurfaceIn(index: number) {
  const reduced = useReducedMotion();
  return useMemo(() => {
    const at = staggerDelay(index);
    if (at === null) return undefined;
    if (reduced) return FadeIn.duration(motion.quick).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
    return new Keyframe({
      0: { opacity: 0, transform: [{ scale: motion.scale.surface }] },
      100: { easing: EASE_OUT, opacity: 1, transform: [{ scale: 1 }] },
    })
      .duration(motion.fast)
      .delay(at);
  }, [index, reduced]);
}

/**
 * Why something was refused (a wrong link, a mistyped address): the message rises 8 pt over
 * 200 ms. Reduced motion: it fades, no travel. The field at fault shakes with `useShake`.
 */
export function useProblemIn() {
  const reduced = useReducedMotion();
  return useMemo(
    () =>
      reduced
        ? FadeIn.duration(motion.quick).easing(EASE_OUT).reduceMotion(ReduceMotion.Never)
        : FadeInDown.duration(motion.contentInsert)
            .easing(EASE_OUT)
            .withInitialValues({ transform: [{ translateY: motion.distance.base }] }),
    [reduced],
  );
}

/**
 * A notice appearing (open) and leaving (close: faster and quieter than the open). Opacity only,
 * so reduced motion keeps both: the room it takes snaps instead (F6).
 */
export const NOTICE_IN = FadeIn.duration(motion.contentInsert).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
export const NOTICE_OUT = FadeOut.duration(motion.exit).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

/**
 * A placeholder leaving as its content arrives (F1): a 150 ms fade under the content's own
 * entrance. Opacity only, so it plays under reduced motion too. `SkeletonReveal` does this for a
 * block; this is for a screen whose content arrives some other way (a step of a flow).
 */
export const SKELETON_OUT = FadeOut.duration(motion.exit).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);

/**
 * A row leaving a list: it fades out quickly, most of the way in its first frames (ease-out), so
 * the row rising into its place does not draw over it. Opacity only, so it plays under reduced
 * motion too.
 */
export const ROW_OUT = FadeOut.duration(motion.colorChange).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
/**
 * The rows below a leaving row closing the gap, at once: the space frees while the row fades, and
 * a close is never delayed. It animates layout on every sibling row, so keep it to short lists.
 * Reduced motion: the gap jumps shut (travel), while the row still fades (`ROW_OUT`).
 */
export const CLOSE_UP = LinearTransition.duration(motion.contentInsert).easing(EASE_OUT);

/** A surface on screen changing shape (the status island's morph). */
export const MORPH = LinearTransition.duration(motion.morph).easing(EASE_IN_OUT);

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
 * An entrance held until `go` (a screen opened under the launch splash waits until the splash has
 * left, so the entrance is seen rather than its last frames), then played once: it fades in over
 * `duration` after `delay`, rising `rise` points and settling from `fromScale` as it does. The part
 * is laid out (and can be tapped) from the first frame. Reduced motion: a fade over
 * `reducedDuration` (150 ms), with no travel, no scale and no delay.
 */
export function useHeldEntrance(
  go: boolean,
  {
    delay = 0,
    duration = motion.fast,
    fromScale = 1,
    reducedDuration = motion.quick,
    rise = 0,
  }: { delay?: number; duration?: number; fromScale?: number; reducedDuration?: number; rise?: number } = {},
) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  useEffect(() => {
    if (!go) return;
    progress.set(
      reduced
        ? // The fade is the reduced-motion design itself, so the system setting must not skip it.
          withTiming(1, { duration: reducedDuration, easing: EASE_OUT, reduceMotion: ReduceMotion.Never })
        : withDelay(delay, withTiming(1, { duration, easing: EASE_OUT })),
    );
  }, [delay, duration, go, progress, reduced, reducedDuration]);
  return useAnimatedStyle(() => {
    const p = progress.get();
    if (reduced) return { opacity: p };
    return { opacity: p, transform: [{ translateY: (1 - p) * rise }, { scale: fromScale + (1 - fromScale) * p }] };
  });
}

/**
 * A rare, earned moment arriving (a success badge, an empty state's mark): it pops from 85% with a
 * slight overshoot. It does not turn: a turn on a circle shows nothing and on a tick reads as a
 * wobble (R6). `rotate` (degrees it starts turned by, settling upright) is there for a mark whose
 * shape makes the turn read; no caller needs it today. The delay runs on the UI thread, so a busy
 * JS thread as data lands never slips it. Reduced motion: it fades in over 150 ms, with no delay.
 */
export function usePop(delay = 0, duration: number = motion.emphasis, rotate?: number) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(
      reduced
        ? // The fade is the reduced-motion design itself, so the system setting must not skip it.
          withTiming(1, { duration: motion.quick, easing: EASE_OUT, reduceMotion: ReduceMotion.Never })
        : withDelay(delay, withTiming(1, { duration, easing: EASE_POP })),
    );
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
