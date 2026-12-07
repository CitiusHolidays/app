import { Platform } from 'react-native';

import { clients } from './clients';
import { logEvent } from './safe-log';

/** The last answer read from the phone; null until the first read finishes. */
let lastKnown: boolean | null = null;
let atBoot: Promise<boolean> | null = null;

/**
 * Whether this phone holds a session cookie (SecureStore, written by Better Auth's Expo plugin).
 * Read from the phone only: no request is made, so it answers as fast offline as online.
 */
export async function hasStoredSession(): Promise<boolean> {
  const auth = Platform.OS === 'web' ? undefined : (clients?.auth as { getCookie?: () => Promise<string> } | undefined);
  let value: boolean;
  try {
    value = Boolean(await auth?.getCookie?.());
  } catch (error) {
    logEvent('session.cookie-read-failed', error);
    value = false;
  }
  lastKnown = value;
  return value;
}

/** Starts the start-up read once (from the root layout's module), so it runs while the app loads. */
export function readStoredSessionAtBoot(): Promise<boolean> {
  atBoot ??= hasStoredSession();
  return atBoot;
}

/** The latest finished read (the start-up one on a cold start), or null if none has finished. */
export function lastKnownStoredSession(): boolean | null {
  return lastKnown;
}
