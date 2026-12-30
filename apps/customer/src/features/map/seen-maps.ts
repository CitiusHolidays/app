import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

import { logEvent } from '@/lib/safe-log';

import { MAP_BUILT } from './map-built';
import type * as MapStore from './map-store';

/**
 * The wipe of the last person's maps, made sure. What is still to go is written on the phone before anything is deleted,
 * and taken off only once it is gone, so a wipe that fails or is cut short is done at the next start. Until MapLibre's own
 * store has gone, no map is drawn (`useMapHeld`).
 */

/** Beside the folder of the saved maps, not in it: that one goes. Holds `all`, or `store` when only MapLibre's own is left. */
const mark = () => new File(Paths.document, 'map-wipe-due');
/** On Android a map is destroyed only a message or two after React has let go of it. */
const LET_GO = 500;

interface Left {
  /** The app's own files. */
  files: boolean;
  /** No map may be drawn. */
  held: boolean;
  /** MapLibre's own store. */
  store: boolean;
}

let left: Left | null = null;
/** Counts the wipes asked for: one that began before the last was asked does not answer for it. */
let turn = 0;
/** Maps on the screen now, and whether there was one since the app started. */
let up = 0;
let drawn = false;
const waiting = new Set<() => void>();
const listeners = new Set<() => void>();

function read(): Left {
  try {
    const file = mark();
    if (!file.exists) return { files: false, held: false, store: false };
    // One cut short as it was written is empty: all of it is due.
    return { files: file.textSync() !== 'store', held: MAP_BUILT, store: true };
  } catch (error) {
    logEvent('map.wipe-read-failed', error);
    return { files: true, held: MAP_BUILT, store: true };
  }
}

const now = () => (left ??= read());

function set(next: Partial<Left>) {
  left = { ...now(), ...next };
  try {
    if (left.files || left.store) mark().writeSync(left.files ? 'all' : 'store');
    else if (mark().exists) mark().delete();
  } catch (error) {
    logEvent('map.wipe-write-failed', error);
  }
  for (const listener of listeners) listener();
}

/** What a wipe before this start left to do. */
export const wipeLeft = (): Pick<Left, 'files' | 'store'> => now();

/** To be called before anything of the traveller's is deleted. Every map goes from the screen. Never throws; the answer is for `filesGone`. */
export function wipeDue(): number {
  turn += 1;
  set({ files: true, held: MAP_BUILT, store: true });
  return turn;
}

/** The app's own files have gone, as asked for by the `wipeDue` that gave `asked`. */
export function filesGone(asked: number) {
  if (asked === turn) set({ files: false });
}

/** A map is on the screen, until what it returns is called. */
export function mapUp() {
  up += 1;
  drawn = true;
  return () => {
    up -= 1;
    if (up > 0) return;
    for (const go of waiting) go();
    waiting.clear();
  };
}

/** Settles when no map is on the screen. */
export async function mapsDown() {
  if (up > 0) await new Promise<void>((resolve) => waiting.add(resolve));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
const isHeld = () => now().held;

/** Whether a map must wait, or go: the last person's squares are still in MapLibre's store. */
export const useMapHeld = () => useSyncExternalStore(subscribe, isHeld);

async function forget(): Promise<void> {
  if (MAP_BUILT) {
    await mapsDown();
    if (drawn) await new Promise((resolve) => setTimeout(resolve, LET_GO));
  }
  // Whatever was asked for until now, this one does.
  const asked = turn;
  if (MAP_BUILT) {
    // Read only now, so that a start never loads the map's code for the sake of a later sign-out. (Jest cannot follow import().)
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { emptyStore, resetStore } = require('./map-store') as typeof MapStore;
    try {
      await resetStore();
    } catch (error) {
      // Emptied at least, where the file cannot go. It stays due.
      await emptyStore().catch(() => undefined);
      throw error;
    }
  }
  if (asked !== turn) return forget();
  // A map writes what still comes in for it after a reset, and none says when it has really gone. So after a run with a map
  // the store goes once more at the next start, when there has been none.
  set({ held: false, store: drawn });
}

let running = false;

/**
 * Takes away MapLibre's own store of the squares it has shown (`mbgl-offline.db` on Android): the file itself, as one that
 * is only emptied can still hold what was in it. Begins once no map is on the screen. On its own time: nothing waits for
 * it, or fails with it. One that failed is tried again when a map is wanted, and at the next start.
 */
export function forgetSeenMaps() {
  if (running) return;
  running = true;
  forget()
    .catch((error: unknown) => logEvent('map.seen-delete-failed', error))
    .finally(() => {
      running = false;
    });
}
