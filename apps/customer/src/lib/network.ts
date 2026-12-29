import { useNetworkState } from 'expo-network';
import { useEffect } from 'react';

let last = true;
/** Whether there was a line when it was last looked at: each new screen is told nothing for its first moments. */
export const wasOnline = () => last;

/** True unless the device reports no connection. Unknown counts as online; requests decide. */
export function useOnline() {
  const state = useNetworkState();
  const online = state.isConnected !== false && state.isInternetReachable !== false;
  const known = state.isConnected !== undefined;
  useEffect(() => {
    if (known) last = online;
  }, [known, online]);
  return online;
}
