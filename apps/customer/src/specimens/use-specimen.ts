import { useCallback } from 'react';

import { useStoredValue } from '@/lib/app-store';
import { SPECIMEN } from '@/lib/specimen';
import { SPECIMEN_KEY } from '@/lib/store-keys';

import { resolveSeed, resolveVariants, type Seed, type SpecimenSetting, type Surface } from './variants';

/** The stored specimen choice; a normal build reads nothing and draws the recommended variants. */
export function useSpecimenSetting() {
  const [stored, setStored] = useStoredValue<SpecimenSetting | null>(SPECIMEN ? SPECIMEN_KEY : null, null);
  const choose = useCallback(
    (surface: Surface, variant: string) => setStored((current) => ({ ...current, variants: { ...current?.variants, [surface]: variant } })),
    [setStored]
  );
  const seed = useCallback((next: Seed) => setStored((current) => ({ ...current, seed: next })), [setStored]);
  const reset = useCallback(() => setStored(null), [setStored]);
  return { choose, reset, seed, stored };
}

/** The variant of each Phase 3 surface to draw. */
export function useVariants() {
  return resolveVariants(useSpecimenSetting().stored, SPECIMEN);
}

/** The fake data to draw instead of the traveller's own (`off` in a normal build). */
export function useSeed(): Seed {
  return resolveSeed(useSpecimenSetting().stored, SPECIMEN);
}
