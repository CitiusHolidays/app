import { clients } from './clients';

/** How many times the app's own connection to Citius has opened. */
export const timesConnected = () => clients?.convex.connectionState().connectionCount ?? 0;

/**
 * Calls back each time the app's own connection to Citius opens again. A line can go silent without the phone noticing;
 * this connection notices within a minute, and tries until it is through.
 */
export function onConnected(listener: () => void): () => void {
  let before = timesConnected();
  return (
    clients?.convex.subscribeToConnectionState(({ connectionCount }) => {
      const opened = connectionCount > before;
      before = connectionCount;
      if (opened) listener();
    }) ?? (() => undefined)
  );
}
