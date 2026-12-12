import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';

import { SPECIMEN } from '@/lib/specimen';
import { logEvent } from '@/lib/safe-log';

/**
 * States that are hard to reach on purpose (a refused stop, everyone here, an upload half done),
 * faked on this phone only, in the UI layer, for screenshots. Nothing faked is saved or sent.
 *
 * Builds made with EXPO_PUBLIC_SPECIMEN=1 (and dev builds) read them from a dev setting, picked on
 * `/dev/specimen`. Every other build always shows the real state.
 */
export const FAKES = {
  connection: { label: 'Connection', options: ['real', 'offline', 'connecting'] },
  island: { label: 'Island', options: ['real', 'sending', 'upload', 'synced'] },
  headcount: { label: 'Headcount', options: ['real', 'allClear', 'half', 'some'] },
  refusedStop: { label: 'Refused stop', options: ['real', 'refused'] },
  // The selected trip as if under way today (see `underwayTrip`), with phones on its roster.
  trip: { label: 'Trip', options: ['real', 'underway'] },
  // The up-next card in Direction B's glass rim (real) or on raised paper only, to compare the two.
  upNext: { label: 'Up next card', options: ['real', 'raised'] },
} as const;

export type Fake = keyof typeof FAKES;
export type FakeOf<F extends Fake> = (typeof FAKES)[F]['options'][number];
type Fakes = { [F in Fake]: FakeOf<F> };

export const REAL: Fakes = { connection: 'real', headcount: 'real', island: 'real', refusedStop: 'real', trip: 'real', upNext: 'real' };

/**
 * Who a faked headcount shows marked, from the travellers in roster order: everyone, every second
 * one, or about one in twenty (mockup A's "14 of 300").
 */
export function fakedPresent(fake: Exclude<FakeOf<'headcount'>, 'real'>, travelling: readonly string[]): ReadonlySet<string> {
  if (fake === 'allClear') return new Set(travelling);
  const every = fake === 'half' ? 2 : 20;
  return new Set(travelling.filter((_, index) => index % every === 0));
}

/** The saved fakes, keeping only known states; anything else is real. */
export function readFakes(raw: string | null): Fakes {
  let saved: unknown = null;
  try {
    saved = raw ? JSON.parse(raw) : null;
  } catch {
    saved = null;
  }
  const record = saved && typeof saved === 'object' ? (saved as Record<string, unknown>) : {};
  return Object.fromEntries(
    (Object.keys(FAKES) as Fake[]).map((fake) => {
      const value = record[fake];
      const allowed: readonly string[] = FAKES[fake].options;
      return [fake, typeof value === 'string' && allowed.includes(value) ? value : REAL[fake]];
    })
  ) as Fakes;
}

const KEY = 'citius-connect.specimen-fakes';
let fakes: Fakes = REAL;
let read = false;
/** When the under-way trip was picked (or first read after a launch): its day is built around it. */
let underwayAt = 0;

/** The moment the faked under-way trip is built around; fixed while the fake stays on. */
export function underwayTime() {
  return underwayAt;
}
const listeners = new Set<() => void>();

function current() {
  if (!SPECIMEN) return REAL;
  if (!read) {
    read = true;
    try {
      fakes = readFakes(Storage.getItemSync(KEY));
    } catch (error) {
      logEvent('specimen.read-failed', error);
    }
    if (fakes.trip === 'underway') underwayAt = Date.now();
  }
  return fakes;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Changes the fakes (specimen builds only) and keeps them for the next launch. */
export function setFakes(change: (previous: Fakes) => Fakes) {
  if (!SPECIMEN) return;
  const was = current();
  fakes = change(was);
  if (fakes.trip === 'underway' && was.trip !== 'underway') underwayAt = Date.now();
  try {
    Storage.setItemSync(KEY, JSON.stringify(fakes));
  } catch (error) {
    logEvent('specimen.save-failed', error);
  }
  for (const listener of listeners) listener();
}

export function useFakes(): Fakes {
  return useSyncExternalStore(subscribe, current, current);
}

/** The faked state for `fake`, or 'real'. */
export function useFake<F extends Fake>(fake: F): FakeOf<F> {
  return useFakes()[fake];
}
