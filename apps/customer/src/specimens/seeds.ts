/**
 * Fake data for hard-to-reach states, so the owner can see each one on a device; never real data.
 * Builds with the specimen route on (dev, or EXPO_PUBLIC_SPECIMEN=1) read the seed stored on
 * `/dev/specimen`; every other build draws the traveller's own data.
 */
export const SEEDS = {
  off: 'Real data',
  trips: 'Five trips: one under way, three to come, one past',
  one: 'One trip, under way',
  // Journeys, the windows.
  noPhoto: 'A trip under way with no photo, one to come, one past',
  three: 'Three trips to come, the first with a very long name',
  past: 'Only past trips',
  inviteNew: 'An invite waiting, no trips yet',
  notSaved: 'Offline, nothing saved on this phone',
  invite: 'Trips and an invite waiting',
  empty: 'No trips yet',
  loading: 'Still loading',
  offline: 'Offline, saved this morning',
  // The trip page's plan with its own days.
  planAhead: 'A trip not started, plan with its own days',
  planToday: 'A trip under way, plan with its own days',
  planLate: "A trip under way, today's last time passed",
  planDone: 'A finished trip, plan with its own days',
  // The trip page's later parts, each on a trip to come and one just over.
  parts: 'Trips with destination information',
  partsNone: 'The same trips from an older server, without it',
} as const;
export type Seed = keyof typeof SEEDS;

/** What `/dev/specimen` stores on the phone (older builds also stored variant picks; they are ignored). */
export interface SpecimenSetting {
  seed?: string;
  /** CH7, for the owner's pick on a device: Journeys' first cards rise in one after another. */
  stagger?: boolean;
}

/** The seed to draw: always real data in a normal build, and only a seed that still exists. */
export function resolveSeed(stored: SpecimenSetting | null, enabled: boolean): Seed {
  const seed = stored?.seed;
  return enabled && seed && seed in SEEDS ? (seed as Seed) : 'off';
}
