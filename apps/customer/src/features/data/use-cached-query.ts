import { type CachedResult, useCachedAnswer as useCachedAnswerIn } from '@citius/data';

import { useStoredValue } from '@/lib/app-store';

/**
 * Keeps a Convex query's answer on the phone so the screen opens instantly from the encrypted
 * store and keeps working offline (see `useCachedAnswer` in `@citius/data`).
 *
 * @param live the query's current answer (`useQuery`), undefined until it comes
 * @param asking whether the query is running (not skipped)
 */
export function useCachedAnswer<T>(cacheKey: string | null, live: T | undefined, asking: boolean): CachedResult<T> {
  return useCachedAnswerIn<T>(useStoredValue<unknown>(cacheKey, null), cacheKey, live, asking);
}
