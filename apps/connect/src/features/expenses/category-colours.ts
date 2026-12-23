import type { ColorRoles } from '@citius/ui';

/** How strongly the lighter repeats are drawn: far enough from the full colours, and still 3:1 at night. */
const LIGHTER = 0.55;

/**
 * Category segments are data: blue, ink, green and plum, then a lighter green, grey and plum. Seven
 * in all, one for each category the office has, in an order that sets unlike colours side by side.
 * All seven stay apart for people who do not see red, green or blue. Never orange, which only ever
 * means now.
 */
export function segments({ ink, link, plum, success }: ColorRoles) {
  return [
    ...[link, ink, success, plum].map((color) => ({ color, opacity: 1 })),
    ...[success, ink, plum].map((color) => ({ color, opacity: LIGHTER })),
  ];
}
