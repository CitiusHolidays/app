import { useCallback } from 'react';

import { useStoredValue } from '@/lib/app-store';
import { SPECIMEN } from '@/lib/specimen';
import { SPECIMEN_KEY } from '@/lib/store-keys';

import { resolveSeed, type Seed, type SpecimenSetting } from './seeds';

/** The stored specimen seed; a normal build reads nothing and draws real data. */
export function useSpecimenSetting() {
  const [stored, setStored] = useStoredValue<SpecimenSetting | null>(SPECIMEN ? SPECIMEN_KEY : null, null);
  const seed = useCallback((next: Seed) => setStored({ seed: next }), [setStored]);
  return { seed, stored };
}

/** The fake data to draw instead of the traveller's own (`off` in a normal build). */
export function useSeed(): Seed {
  return resolveSeed(useSpecimenSetting().stored, SPECIMEN);
}
