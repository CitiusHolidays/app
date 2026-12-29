import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, GestureStateManager, useManualGesture } from 'react-native-gesture-handler';

import { fingerDown } from './flight';

/**
 * Hears every finger that comes down in the app, on the UI thread, before anything under it does: the
 * phone's own tab bar too, of which React Native's touches say nothing on Android. It only listens:
 * the gesture is given up in the same moment, so it never takes a touch from a tab, a scroll or a swipe.
 */
export function FingersHeard({ children }: { children: ReactNode }) {
  const { height } = useWindowDimensions();
  const heard = useManualGesture({
    cancelsTouchesInView: false,
    onTouchesDown: (event) => {
      'worklet';
      const touch = event.changedTouches[0];
      if (touch) fingerDown(touch.absoluteY, height);
      GestureStateManager.fail(event.handlerTag);
    },
  });
  return (
    <GestureDetector gesture={heard}>
      <View collapsable={false} style={styles.fill}>
        {children}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
