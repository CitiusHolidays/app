import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';

import { SPECIMEN } from '@/lib/specimen';
import { logEvent } from '@/lib/safe-log';

/**
 * Phase 3 specimens: two or three takes on each surface where the taste is open, for the owner to
 * pick from on a device. Each surface's takes live in their own files (`*-variants.tsx`), so the
 * takes that lose are deleted with their file and their line here.
 *
 * Builds made with EXPO_PUBLIC_SPECIMEN=1 (and dev builds) read the choice from a dev setting,
 * picked on `/dev/specimen`. Every other build always shows the recommended take, the first.
 */
export const SURFACES = {
  todayNext: {
    label: 'Today · up next',
    options: { A: 'Up-next card (23)', B: 'Departure widget (39)' },
  },
  todayCount: {
    label: 'Today · headcount card',
    options: { A: 'Tick bar (20)', B: 'Bus checklist (19)' },
  },
  roster: {
    label: 'Headcount · roster',
    options: { A: 'Grouped, shape at the edge (22 + 19)', B: 'Signal rows (22)', C: 'Compact rows' },
  },
  status: {
    label: 'Sync status',
    options: { A: 'Island + orb (05 + 06)', B: 'Orb only (06)' },
  },
  accessory: {
    label: 'Tab accessory',
    options: { A: 'On (01)', B: 'Off' },
  },
} as const;

export type Surface = keyof typeof SURFACES;
export type VariantOf<S extends Surface> = keyof (typeof SURFACES)[S]['options'] & string;

/**
 * States that are hard to reach on purpose (a refused stop, everyone here, an upload half done),
 * faked on this phone only, in the UI layer, for screenshots. Nothing faked is saved or sent.
 */
export const FAKES = {
  connection: { label: 'Connection', options: ['real', 'offline', 'connecting'] },
  island: { label: 'Island', options: ['real', 'sending', 'upload', 'synced', 'refused'] },
  headcount: { label: 'Headcount', options: ['real', 'allClear', 'half'] },
  refusedStop: { label: 'Refused stop', options: ['real', 'refused'] },
} as const;

export type Fake = keyof typeof FAKES;
export type FakeOf<F extends Fake> = (typeof FAKES)[F]['options'][number];

export interface Choices {
  fakes: { [F in Fake]: FakeOf<F> };
  variants: { [S in Surface]: VariantOf<S> };
}

const firstOption = <S extends Surface>(surface: S) => Object.keys(SURFACES[surface].options)[0] as VariantOf<S>;

export const DEFAULTS: Choices = {
  fakes: { connection: 'real', headcount: 'real', island: 'real', refusedStop: 'real' },
  variants: {
    accessory: firstOption('accessory'),
    roster: firstOption('roster'),
    status: firstOption('status'),
    todayCount: firstOption('todayCount'),
    todayNext: firstOption('todayNext'),
  },
};

/** The saved choices, keeping only known surfaces and options; anything else is the default. */
export function readChoices(raw: string | null): Choices {
  let saved: unknown = null;
  try {
    saved = raw ? JSON.parse(raw) : null;
  } catch {
    saved = null;
  }
  const record = (value: unknown) => (value && typeof value === 'object' ? (value as Record<string, unknown>) : {});
  const variants = record(record(saved).variants);
  const fakes = record(record(saved).fakes);
  const pick = <T extends string>(value: unknown, allowed: readonly string[], fallback: T) =>
    typeof value === 'string' && allowed.includes(value) ? (value as T) : fallback;
  return {
    fakes: Object.fromEntries(
      (Object.keys(FAKES) as Fake[]).map((fake) => [fake, pick(fakes[fake], FAKES[fake].options, DEFAULTS.fakes[fake])])
    ) as Choices['fakes'],
    variants: Object.fromEntries(
      (Object.keys(SURFACES) as Surface[]).map((surface) => [
        surface,
        pick(variants[surface], Object.keys(SURFACES[surface].options), DEFAULTS.variants[surface]),
      ])
    ) as Choices['variants'],
  };
}

const KEY = 'citius-connect.specimen-choices';
let choices: Choices = DEFAULTS;
let read = false;
const listeners = new Set<() => void>();

function current() {
  if (!SPECIMEN) return DEFAULTS;
  if (!read) {
    read = true;
    try {
      choices = readChoices(Storage.getItemSync(KEY));
    } catch (error) {
      logEvent('specimen.read-failed', error);
    }
  }
  return choices;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Changes the choices (specimen builds only) and keeps them for the next launch. */
export function setChoices(change: (previous: Choices) => Choices) {
  if (!SPECIMEN) return;
  choices = change(current());
  try {
    Storage.setItemSync(KEY, JSON.stringify(choices));
  } catch (error) {
    logEvent('specimen.save-failed', error);
  }
  for (const listener of listeners) listener();
}

export function useChoices(): Choices {
  return useSyncExternalStore(subscribe, current, current);
}

/** The take this build shows for `surface`. */
export function useVariant<S extends Surface>(surface: S): VariantOf<S> {
  return useChoices().variants[surface];
}

/** The faked state for `fake`, or 'real'. */
export function useFake<F extends Fake>(fake: F): FakeOf<F> {
  return useChoices().fakes[fake];
}
