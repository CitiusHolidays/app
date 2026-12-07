import { useEffect, useState } from 'react';

import type { StoredValue } from '../store-hooks';

import { CACHE_SHAPE, cachedResult, type CachedResult, readCached } from './cached-result';

/**
 * Keeps a Convex query's answer on the phone so the screen opens instantly from the encrypted
 * store and keeps working offline: the last answer is shown at once (on a slow 3G link the live
 * answer can take seconds), the live answer replaces it as soon as it arrives, and each new
 * answer is saved for next time.
 *
 * @param stored the app's `useStoredValue(cacheKey, null)` for the same key
 * @param live the query's current answer (`useQuery`), undefined until it comes
 * @param asking whether the query is running (not skipped)
 */
export function useCachedAnswer<T>(
  stored: StoredValue<unknown>,
  cacheKey: string | null,
  live: T | undefined,
  asking: boolean
): CachedResult<T> {
  const [saved, setStored, loaded] = stored;
  // The last live answer for this key, remembered during render (React's "previous value" pattern).
  const [held, setHeld] = useState<{ key: string | null; value: T } | null>(null);
  if (live !== undefined && (held?.key !== cacheKey || held.value !== live)) setHeld({ key: cacheKey, value: live });
  useEffect(() => {
    if (live !== undefined && cacheKey) void setStored({ savedAt: Date.now(), shape: CACHE_SHAPE, value: live });
    // Convex returns a new object only when the answer changes, so this writes once per change.
  }, [cacheKey, live, setStored]);
  const last = held?.key === cacheKey ? held.value : undefined;
  return cachedResult({ asking, cached: readCached<T>(saved), held: last, live, loaded });
}
