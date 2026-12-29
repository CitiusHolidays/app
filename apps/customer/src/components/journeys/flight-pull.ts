/**
 * The opening's own movement (all on the UI thread): how it runs when let go, and how it follows a
 * finger. It has no end but 0 and 1, and starts from wherever it is at the speed it has, so it can
 * be turned round at any point.
 */

/** How long one beat of the move takes, in seconds, in and on the way back. */
const BEAT = { in: 0.74, out: 0.62 } as const;

/** Near enough to the end, and slow enough, to be there. Back in the seat it is sooner said, as Journeys takes no touch until then. */
const THERE = { in: { distance: 0.0008, speed: 0.01 }, out: { distance: 0.002, speed: 0.025 } } as const;

export interface Moving {
  p: number;
  /** Per second. */
  velocity: number;
}

/** The move `seconds` later: it draws in on `goal` without ever swinging past it. */
export function moveOn({ p, velocity }: Moving, goal: number, seconds: number): Moving {
  'worklet';
  const pace = (2 * Math.PI) / (goal === 1 ? BEAT.in : BEAT.out);
  const away = p - goal;
  const pull = velocity + pace * away;
  const fade = Math.exp(-pace * seconds);
  const next = { p: goal + (away + pull * seconds) * fade, velocity: (velocity - pace * pull * seconds) * fade };
  const there = goal === 1 ? THERE.in : THERE.out;
  const past = goal === 1 ? next.p >= 1 : next.p <= 0;
  if (past || (Math.abs(next.p - goal) < there.distance && Math.abs(next.velocity) < there.speed)) return { p: goal, velocity: 0 };
  return { p: Math.min(1, Math.max(0, next.p)), velocity: next.velocity };
}

/** How far a finger pulls to go all the way through, in points. */
export const TRAVEL = 360;
/** A touch takes hold of the move only after this much movement, in points, or this long, so an impatient tap never stops it. */
export const TAKES_AFTER = 6;
export const TAKES_AFTER_MS = 160;

/** Whether a finger that has the trip as it goes home has turned up again from its lowest point: then it goes on without it. */
export function turnsUp(goal: number, lowest: number, y: number) {
  'worklet';
  return goal === 0 && y <= lowest - TAKES_AFTER;
}

/** Where the move is for a finger `down` points below where it took hold at `from`. */
export function pulledTo(from: number, down: number) {
  'worklet';
  return Math.min(1, Math.max(0, from - down / TRAVEL));
}

/** The move's speed for a finger's, in points a second downwards. */
export function pullSpeed(fingerSpeed: number) {
  'worklet';
  return Math.min(7, Math.max(-7, -fingerSpeed / TRAVEL));
}

/** Pulled this far down from the open trip, letting go goes back to the seat. */
export const LETS_GO_AT = 0.86;
/** Once past it, it counts as short again only this much further up. */
const REARM = 16 / TRAVEL;

/** Whether the pull has crossed the line, for the one tick that says letting go will close the trip. */
export function crossedLine(was: boolean, p: number) {
  'worklet';
  return was ? p < LETS_GO_AT + REARM : p < LETS_GO_AT;
}

/**
 * Which end the move goes to when let go. Pulled down from the open trip, it closes once it is past
 * the line or was thrown there. Caught on its way in, it goes the way it was pulled; not pulled at
 * all, it carries on. Sent home (`goal` 0: Back, or a pull let go of), it goes home whatever a finger
 * does: one that moves up then is a scroll of Journeys come too soon. Only a tap turns it round.
 */
export function landsAt({ crossed, direction, from, goal, p, velocity }: { crossed: boolean; /** The finger's last way: 1 down, -1 up, 0 none. */ direction: number; from: number; goal: number; p: number; velocity: number }): 0 | 1 {
  'worklet';
  if (goal === 0) return 0;
  if (from >= 1) return p + velocity * 0.18 > LETS_GO_AT + (crossed ? REARM : 0) ? 1 : 0;
  if (Math.abs(velocity) > 0.4) return velocity > 0 ? 1 : 0;
  return direction > 0 ? 0 : 1;
}
