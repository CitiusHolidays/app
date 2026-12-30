import { useAppTheme } from '@citius/ui';
import { useState } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { underClock } from '@/components/clock-over';

import { GroundBand } from './ground-band';

/**
 * Whether the clock over the large map is white by day. It is as it was on the page when the map opened, white over the
 * trip's photo, until the phone turns dark or light: then it is the scheme's own. An iPhone goes back to the first once
 * the phone is as it was (RCTFabricModalHostViewController keeps it), Android does not.
 */
function useWhiteByDay() {
  const { scheme } = useAppTheme();
  const [first] = useState(() => ({ scheme, under: underClock() }));
  const [turned, setTurned] = useState(false);
  if (scheme !== first.scheme && !turned) setTurned(true);
  return scheme === 'light' && first.scheme === 'light' && first.under === 'photo' && !(turned && Platform.OS === 'android');
}

/**
 * The band under the clock and the battery on the large map, so that none of the map's names runs through them: solid as
 * far as they go, and fading out just below, as over every page. It is the map's own ground, and navy where the clock is
 * white by day.
 */
export function ClockBand() {
  const { color } = useAppTheme();
  const { top } = useSafeAreaInsets();
  return <GroundBand ground={useWhiteByDay() ? color.navy : color.mapGround} height={top} testID="clock-band" />;
}
