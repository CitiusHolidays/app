import type { SecureKeyValueStore } from "./clients";

/** How long a write may take before what waits for it goes on. */
export const WRITE_LIMIT_MS = 3_000;

interface Keychain {
  /** The session has been cleared since the app started: from then on `wanted` alone says what a key holds. */
  cleared: boolean;
  /** How many wait for answers to be given up. Meanwhile every call fails at once. */
  givingUp: number;
  /** Writes that went over the limit and have not ended, by key. */
  overdue: Map<string, number>;
  /** Fails each read under way. */
  reads: Set<() => void>;
  /** What each key should hold; a key missing here was cleared. */
  wanted: Map<string, string>;
  /** Lets what waits for each write under way go on. */
  writes: Set<() => void>;
}

const empty = (): Keychain => ({ cleared: false, givingUp: 0, overdue: new Map(), reads: new Set(), wanted: new Map(), writes: new Set() });
let keychain = empty();
const unanswered = () => new Error("The keychain did not answer");

/** The session's keys are about to be deleted: a write still to land must not bring its value back. */
export function forgetWrites() {
  keychain.cleared = true;
  keychain.wanted.clear();
}

/**
 * Fails the reads under way, for an answer whose saving is stuck on one: Better Auth then saves
 * nothing for that key. Otherwise reads have no limit, because a failed one can look like signed out.
 */
export function failReads() {
  keychain.reads.forEach((fail) => fail());
}

/**
 * Gives up the answers being saved, `saves`: whatever they wait for ends now, and they can read and
 * write nothing more. So they end at once, and nothing of them is written after what comes next.
 */
export async function giveUp(saves: Promise<unknown>) {
  const state = keychain;
  state.givingUp += 1;
  failReads();
  state.writes.forEach((goOn) => goOn());
  try {
    await saves;
  } finally {
    state.givingUp -= 1;
  }
}

/**
 * The keychain for the auth client. Better Auth does one thing at a time per key, so a write that
 * never ends would hold up sign-out and the next sign-in for good. Here it holds them up for
 * WRITE_LIMIT_MS. Until such a write ends, and after a clearing, a key reads as what was written last; if it lands
 * after all over something newer, or after a clearing, the newer value (or nothing) is written again.
 */
export function steadyKeychain(storage: SecureKeyValueStore): SecureKeyValueStore {
  const state = empty();
  keychain = state;
  const { overdue, reads, wanted, writes } = state;
  const known = (key: string) => state.cleared || overdue.has(key);
  const shown = (key: string) => wanted.get(key) || null;

  /** After a late write of `landed`: puts back what the key should hold. A failed repair leaves nothing better to do. */
  const repair = async (key: string, landed: string) => {
    const now = wanted.get(key) ?? "";
    if (now !== landed) await write(key, now).catch(() => undefined);
  };

  const write = (key: string, value: string) =>
    new Promise<void>((resolve, reject) => {
      let late = false;
      const goOn = () => {
        clearTimeout(limit);
        writes.delete(goOn);
        late = true;
        overdue.set(key, (overdue.get(key) ?? 0) + 1);
        // Once more, so that one stuck call does not leave an older value on the phone.
        if (!state.givingUp && wanted.get(key) === value) {
          storage.setItemAsync(key, value).then(
            () => repair(key, value),
            () => undefined
          );
        }
        resolve();
      };
      const limit = setTimeout(goOn, WRITE_LIMIT_MS);
      writes.add(goOn);
      const ended = async (landed: boolean) => {
        clearTimeout(limit);
        writes.delete(goOn);
        if (!late) return;
        if (landed) await repair(key, value);
        const left = overdue.get(key)! - 1;
        if (left > 0) overdue.set(key, left);
        else overdue.delete(key);
      };
      storage.setItemAsync(key, value).then(
        () => ended(true).then(resolve),
        (error: unknown) => ended(false).then(() => reject(error))
      );
    });

  const read = (key: string) =>
    new Promise<string | null>((resolve, reject) => {
      const fail = () => reject(unanswered());
      reads.add(fail);
      storage
        .getItemAsync(key)
        .then(resolve, reject)
        .finally(() => reads.delete(fail));
    });

  return {
    getItem: (key) => (known(key) ? shown(key) : storage.getItem(key)),
    getItemAsync: async (key) => {
      if (state.givingUp) throw unanswered();
      return known(key) ? shown(key) : read(key);
    },
    setItem: (key, value) => {
      wanted.set(key, value);
      storage.setItem(key, value);
    },
    setItemAsync: async (key, value) => {
      if (state.givingUp) throw unanswered();
      wanted.set(key, value);
      return write(key, value);
    },
  };
}
