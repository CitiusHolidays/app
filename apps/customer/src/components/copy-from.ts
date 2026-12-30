import type { CachedResult } from '@citius/data';

import type { I18n } from '@/i18n/i18n';

/**
 * When what is on screen last came from Citius: null while it is the live answer. Without a connection
 * no answer is live, also one that was when the phone lost it.
 */
export const copyFrom = ({ savedAt, status }: Pick<CachedResult<unknown>, 'savedAt' | 'status'>, offline: boolean) => (status === 'live' && !offline ? null : savedAt);

/** "Offline", "Offline. Updated 07:12", or "Updated 07:12". */
export function freshnessText(t: I18n['t'], offline: boolean, time: string | null) {
  if (time === null) return t('common.offline');
  return t(offline ? 'common.offlineUpdated' : 'common.updatedAt', { time });
}
