import { useState } from 'react';

import { useTrips } from '@/features/trips/trips-context';
import { useToast } from '@/lib/toast';

/**
 * Pulling the Inbox down refreshes the saved trip, which holds the office's messages. The
 * notifications under them are a live list and need no pull.
 */
export function useRefreshSavedTrip() {
  const { canRefresh, refreshPack } = useTrips('canRefresh', 'refreshPack');
  const [refreshing, setRefreshing] = useState(false);
  const toast = useToast();
  const onRefresh = () => {
    if (!canRefresh) {
      toast('Offline. Showing what is saved on this phone.', 'saved');
      return;
    }
    setRefreshing(true);
    void refreshPack().finally(() => setRefreshing(false));
  };
  return { onRefresh, refreshing };
}
