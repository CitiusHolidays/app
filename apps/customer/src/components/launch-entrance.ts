import { staggerDelay, useHeldEntrance } from '@citius/ui';

import { useLaunchShown } from './launch-curtain';

/**
 * A first screen's entrance, held while the launch screen covers it and started once it has left
 * (or at once, when the screen opens later): the `index`-th part rises `distance` points over
 * 250 ms, `staggerDelay(index)` after the cue (0, 40, 70…). Reduced motion: a 150 ms fade, no rise
 * and no stagger. The part is laid out (and can be tapped) from the first frame.
 */
export function useLaunchEntrance(index: number, distance: number) {
  return useHeldEntrance(useLaunchShown(), { delay: staggerDelay(index) ?? 0, rise: distance });
}
