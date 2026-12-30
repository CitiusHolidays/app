import { useReducedTransparency } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { clearOf, verticalGradient } from '@/components/gradient';
import { VEIL_FADE } from '@/components/status-veil';

/**
 * A band along the top of a map, so that none of its names runs through what stands there: the `ground`, solid for the
 * first `height` points, and fading out just below. With Reduce Transparency it ends there.
 */
export function GroundBand({ ground, height, testID }: { ground: string; height: number; testID: string }) {
  const solid = useReducedTransparency();
  const whole = height + VEIL_FADE;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.band, { height: solid ? height : whole }, solid ? { backgroundColor: ground } : verticalGradient([ground, ground, clearOf(ground)], [0, height / whole, 1])]}
      testID={testID}
    />
  );
}

const styles = StyleSheet.create({
  band: { left: 0, position: 'absolute', right: 0, top: 0 },
});
