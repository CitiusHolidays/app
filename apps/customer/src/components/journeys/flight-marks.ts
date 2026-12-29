declare const process: { env: Record<string, string | undefined> };

/** Written out literally so Expo inlines it at build time (as in `@citius/core/perf`). */
export const MEASURES = process.env.EXPO_PUBLIC_PERF_LOG === '1';

/**
 * One line in the device log for each time a trip was opened or closed through its window from end to
 * end (a pull let go of, or a turn half way, is not timed), for
 * `.claude/skills/verify-citius-apps/scripts/time-opening.mjs`. All in ms: the longest gap between two frames, and from the tap: the first
 * frame, the place filling the screen, the page being there with nothing of the layer over it to take
 * a touch, and rest. 0: it never got there.
 */
export function reportFlight(name: 'closing' | 'opening', { filled, first, gap, rest, touchable }: { filled: number; first: number; gap: number; rest: number; touchable: number }) {
  if (MEASURES) console.log(`[citius-opening] ${JSON.stringify({ filled, first, gap: Math.round(gap * 10) / 10, name, rest, touchable })}`);
}

/** And one for the first real touch that reaches the page after each opening, in ms from the tap that opened it. */
export function reportTouch(ms: number) {
  if (MEASURES) console.log(`[citius-opening] ${JSON.stringify({ ms, name: 'touch' })}`);
}

/** And one for a finger that comes down on the tabs as a trip comes home, in ms from Back: whether the layer was still there to take away. */
export function reportBar(ms: number, there: boolean) {
  if (MEASURES) console.log(`[citius-opening] ${JSON.stringify({ ms, name: 'tabs', there })}`);
}
