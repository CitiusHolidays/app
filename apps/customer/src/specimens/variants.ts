/**
 * Phase 3 specimens: the surfaces where the owner picks between variants on a device. Each
 * surface lists its variants and the recommended one, which every normal build uses. Builds with
 * the specimen route on (dev, or EXPO_PUBLIC_SPECIMEN=1) read the choice stored by the switcher on
 * `/dev/specimen`. Once the owner has picked, delete the losing variants' files and their entries
 * here; a surface left with one variant can drop out of this list.
 */
export const SURFACES = {
  journeys: {
    label: 'Journeys list',
    options: { A: 'Stack: full-width photo cards', B: 'Rails: peek cards per section (10)', C: 'Cover: lead trip full-bleed, then rails' },
    recommended: 'C',
  },
  open: {
    label: 'Open a trip',
    options: { A: 'Grow: the card grows into the trip, drag back (29 + 33)', B: 'Push: the platform push' },
    recommended: 'A',
  },
  hero: {
    label: 'Trip hero',
    options: { A: 'Poster: title at the top of a full-screen photo (09)', B: 'Foot: type on the darkened foot' },
    recommended: 'A',
  },
  stagger: {
    label: 'Hero stagger (34, experiment)',
    options: { A: 'Off: the hero is there at once', B: 'On: the words rise in, and out on scroll' },
    recommended: 'A',
  },
  plan: {
    label: 'Day plan',
    options: { A: 'Pager: day cards on the map palette (16 + 17)', B: 'List: the next days as rows' },
    recommended: 'A',
  },
  actions: {
    label: 'Trip actions',
    options: { A: 'Tray: floating dark bar (11)', B: 'Bar: sticky tour-manager bar (12)' },
    recommended: 'A',
  },
  pass: {
    label: 'Invite pass (14)',
    options: { A: 'Paper pass', B: 'Night pass' },
    recommended: 'A',
  },
  accessory: {
    label: 'Tab accessory (01, iOS 26)',
    options: { A: "On: today's stop above the tabs", B: 'Off' },
    recommended: 'A',
  },
} as const;

export type Surface = keyof typeof SURFACES;
export type VariantOf<S extends Surface> = keyof (typeof SURFACES)[S]['options'];
export type Variants = { [S in Surface]: VariantOf<S> };

/** Fake data for hard-to-reach states, so the owner can see each one; never real data. */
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

export interface SpecimenSetting {
  seed?: string;
  variants?: Partial<Record<string, string>>;
}

export const RECOMMENDED = Object.fromEntries(Object.entries(SURFACES).map(([surface, spec]) => [surface, spec.recommended])) as Variants;

/**
 * The variants to draw: the recommended ones in a normal build; in a specimen build, the stored
 * choice for each surface when it still names a variant (a choice for a deleted variant, or
 * anything else on disk, falls back to the recommended one).
 */
export function resolveVariants(stored: SpecimenSetting | null, enabled: boolean): Variants {
  if (!enabled || !stored?.variants) return RECOMMENDED;
  const chosen = { ...RECOMMENDED } as Record<Surface, string>;
  for (const surface of Object.keys(SURFACES) as Surface[]) {
    const value = stored.variants[surface];
    if (value && value in SURFACES[surface].options) chosen[surface] = value;
  }
  return chosen as Variants;
}

/** The seed to draw: always real data in a normal build. */
export function resolveSeed(stored: SpecimenSetting | null, enabled: boolean): Seed {
  const seed = stored?.seed;
  return enabled && seed && seed in SEEDS ? (seed as Seed) : 'off';
}
