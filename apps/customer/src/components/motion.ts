import { motion } from '@citius/ui';
import { Easing, FadeInDown, FadeInRight } from 'react-native-reanimated';

/**
 * The customer app's motion scale (emil-design-eng, transitions.dev tokens). Everything moves
 * with transform and opacity only, on the UI thread, and reduced motion keeps the fades and drops
 * the travel. Shared entrances (`FADE_IN`, `Rise`, `Pop`, `Arrive`) live in `@citius/ui`.
 */
/** Strong ease-out: anything arriving or leaving. */
export const EASE_OUT = Easing.bezier(...motion.easeOut);
export const MOTION = {
  /** Per-item stagger; keep the total under ~300ms. */
  stagger: motion.stagger,
  /** Text and small surface swaps. */
  quick: motion.quick,
  /** Content arriving, steps changing. */
  fast: motion.fast,
  /** Rare moments: a success badge, a reveal. */
  emphasis: motion.emphasis,
  /** Travel for content rising into place. */
  rise: motion.rise,
} as const;

/** A line of text swapping in place (transitions.dev text swap: 4pt, 150ms). */
export const TEXT_SWAP_IN = FadeInDown.duration(MOTION.quick).easing(EASE_OUT).withInitialValues({ transform: [{ translateY: 4 }] });

/** The next step of a flow taking the place of the last (transitions.dev page slide: 8pt, 250ms). */
export const STEP_IN = FadeInRight.duration(MOTION.fast).easing(EASE_OUT).withInitialValues({ transform: [{ translateX: MOTION.rise }] });
