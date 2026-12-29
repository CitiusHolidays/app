import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * The SecureStore keys `@better-auth/expo` writes, with `storagePrefix` set to the app scheme
 * (see `createAppAuthClient`). The plugin itself only clears them when `/sign-out` is called.
 */
export function sessionStorageKeys(scheme: string) {
  return [`${scheme}_cookie`, `${scheme}_session_data`];
}

/** The plugin splits large values into `<key>.<n>` or `<key>.<slot>.<n>` chunks, at most 100. */
const MAX_CHUNKS = 100;

interface DeletableStore {
  deleteItemAsync: (key: string) => Promise<void>;
  getItemAsync: (key: string) => Promise<string | null>;
}

/** Deletes the session keys (`sessionStorageKeys`) and every chunk the plugin split them into. */
export async function deleteStoredSession(storage: DeletableStore, keys: readonly string[]) {
  for (const key of keys) {
    await storage.deleteItemAsync(key);
    for (const prefix of [key, `${key}.0`, `${key}.1`]) {
      for (let index = 0; index < MAX_CHUNKS; index += 1) {
        const chunk = `${prefix}.${index}`;
        if (!(await storage.getItemAsync(chunk))) break;
        await storage.deleteItemAsync(chunk);
      }
    }
  }
}

interface SessionAtom {
  get: () => Record<string, unknown>;
  set: (value: Record<string, unknown>) => void;
}

/**
 * Forgets the session on this device without the server: empties the in-memory session, so Convex
 * drops its token at once, and deletes the stored cookie and session cache.
 *
 * @param auth the app's Better Auth client (null when the app has no configuration)
 * @param keys the app's `sessionStorageKeys`
 * @param withoutRequests runs the clearing with no request able to put the session back
 *   (`clearWithoutRequests` in @citius/core)
 */
export function clearLocalAuthSession(auth: unknown, keys: readonly string[], withoutRequests: (clear: () => Promise<void>) => Promise<void>) {
  return withoutRequests(() => clearSession(auth, keys));
}

async function clearSession(auth: unknown, keys: readonly string[]) {
  // First what is in memory, which cannot fail or hang.
  // Better Auth types its atoms loosely; the session atom holds the `useSession()` state.
  const atom = (auth as { $store?: { atoms?: { session?: SessionAtom } } } | null | undefined)?.$store?.atoms?.session;
  if (atom) {
    atom.set({ ...atom.get(), data: null, error: null, isPending: false });
  }
  if (Platform.OS !== 'web') {
    await deleteStoredSession(SecureStore, keys);
  }
}
