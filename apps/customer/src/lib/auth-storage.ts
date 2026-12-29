import { clearWithoutRequests } from '@citius/core/session-guard';
import {
  clearLocalAuthSession as clearSession,
  deleteStoredSession as deleteSessionKeys,
  sessionStorageKeys,
} from '@citius/data/auth-storage';

import { APP_SCHEME, clients } from './clients';

/** The SecureStore keys `@better-auth/expo` writes for this app (its scheme is the prefix). */
export const SESSION_STORAGE_KEYS = sessionStorageKeys(APP_SCHEME);

export function deleteStoredSession(storage: Parameters<typeof deleteSessionKeys>[0]) {
  return deleteSessionKeys(storage, SESSION_STORAGE_KEYS);
}

/**
 * Forgets the session on this device without the server: deletes the stored cookie and session
 * cache, and empties the in-memory session so Convex drops its token at once.
 */
export function clearLocalAuthSession() {
  return clearSession(clients?.auth, SESSION_STORAGE_KEYS, clearWithoutRequests);
}
