import { useAppTheme, useReducedTransparency } from '@citius/ui';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { underClock } from '@/components/clock-over';
import { clearOf, verticalGradient } from '@/components/gradient';
import { VEIL_FADE } from '@/components/status-veil';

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
  const solid = useReducedTransparency();
  const ground = useWhiteByDay() ? color.navy : color.mapGround;
  const height = top + VEIL_FADE;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.band, { height: solid ? top : height }, solid ? { backgroundColor: ground } : verticalGradient([ground, ground, clearOf(ground)], [0, top / height, 1])]}
      testID="clock-band"
    />
  );
}

const styles = StyleSheet.create({
  band: { left: 0, position: 'absolute', right: 0, top: 0 },
});
