import { lazy, Suspense, useEffect } from 'react';

import { forgetSeenMaps, mapUp, useMapHeld } from '@/features/map/seen-maps';

import type { StopMapProps } from './stop-map';

// The map's code is read when the first map is drawn, not when the app starts.
const StopMap = lazy(() => import('./stop-map'));

/** The map, on its own ground until it has loaded, and while the last person's maps are still to go from the phone. */
export function LazyMap(props: StopMapProps) {
  const held = useMapHeld();
  useEffect(() => {
    // Tried again, if it failed.
    if (held) forgetSeenMaps();
  }, [held]);
  if (held) return null;
  return (
    <>
      <Suspense fallback={null}>
        <StopMap {...props} />
      </Suspense>
      <Up />
    </>
  );
}

/** Says that a map is on the screen, or on its way there. */
function Up() {
  useEffect(mapUp, []);
  return null;
}
