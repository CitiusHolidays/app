/**
 * How a native stack moves between screens, for both apps' root stacks. The platform's own push
 * and pop (`default`), which carries the platform's back gesture with it; under reduced motion a
 * cross-fade on both platforms, as travel is what reduced motion drops and opacity is what it
 * keeps. Native transitions stay native: this only picks which one.
 *
 * Pure, so the root layouts pass `useReducedMotion()` in and a test can check both answers.
 */
export function stackMotion(reduced: boolean): { animation: "default" | "fade" } {
  return { animation: reduced ? "fade" : "default" };
}
