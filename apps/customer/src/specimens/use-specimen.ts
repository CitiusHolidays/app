import { useCallback } from 'react';

import { useStoredValue } from '@/lib/app-store';
import { SPECIMEN } from '@/lib/specimen';
import { SPECIMEN_KEY } from '@/lib/store-keys';

import { resolveSeed, type Seed, type SpecimenSetting } from './seeds';

/** The stored specimen setting; a normal build reads nothing and draws real data. */
export function useSpecimenSetting() {
  const [stored, setStored] = useStoredValue<SpecimenSetting | null>(SPECIMEN ? SPECIMEN_KEY : null, null);
  const seed = useCallback((next: Seed) => setStored({ ...stored, seed: next }), [setStored, stored]);
  const stagger = useCallback((on: boolean) => setStored({ ...stored, stagger: on }), [setStored, stored]);
  const upNextRaised = useCallback((on: boolean) => setStored({ ...stored, upNextRaised: on }), [setStored, stored]);
  return { seed, stagger, stored, upNextRaised };
}

/**
 * The up-next card's material: B's glass rim around A's card (the board's recommendation), or A's
 * raised paper alone when the specimen asks for it. Glass in a normal build.
 */
export function useUpNextMaterial(): 'glass' | 'raised' {
  const { stored } = useSpecimenSetting();
  return SPECIMEN && stored?.upNextRaised === true ? 'raised' : 'glass';
}

/** CH7's experiment: Journeys' first cards rise in one after another. Off in a normal build. */
export function useStaggerExperiment(): boolean {
  const { stored } = useSpecimenSetting();
  return SPECIMEN && stored?.stagger === true;
}

/** The fake data to draw instead of the traveller's own (`off` in a normal build). */
export function useSeed(): Seed {
  return resolveSeed(useSpecimenSetting().stored, SPECIMEN);
}
