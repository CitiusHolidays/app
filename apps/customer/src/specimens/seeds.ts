/**
 * Fake data for hard-to-reach states, so the owner can see each one on a device; never real data.
 * Builds with the specimen route on (dev, or EXPO_PUBLIC_SPECIMEN=1) read the seed stored on
 * `/dev/specimen`; every other build draws the traveller's own data.
 */
export const SEEDS = {
  off: 'Real data',
  trips: 'Five trips: one under way, three to come, one past',
  one: 'One trip, under way',
  invite: 'Trips and an invite waiting',
  empty: 'No trips yet',
  loading: 'Still loading',
  offline: 'Offline, saved yesterday',
} as const;
export type Seed = keyof typeof SEEDS;

/** What `/dev/specimen` stores on the phone (older builds also stored variant picks; they are ignored). */
export interface SpecimenSetting {
  seed?: string;
  /** CH7, for the owner's pick on a device: Journeys' first cards rise in one after another. */
  stagger?: boolean;
  /** For the owner's pick: the trip's up-next card in Direction A's raised paper alone, not in B's glass rim. */
  upNextRaised?: boolean;
}

/** The seed to draw: always real data in a normal build, and only a seed that still exists. */
export function resolveSeed(stored: SpecimenSetting | null, enabled: boolean): Seed {
  const seed = stored?.seed;
  return enabled && seed && seed in SEEDS ? (seed as Seed) : 'off';
}
