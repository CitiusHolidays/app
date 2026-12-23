import { NativeTabs } from 'expo-router/native-tabs';
import { StyleSheet, View } from 'react-native';

import { AccessoryContent, useAccessoryWords } from './today-accessory';

/**
 * The tab accessory as iOS 26's own bottom accessory: the full capsule when it stands above the
 * bar, one line when the bar shrinks and it sits inline.
 */
export function NativeAccessoryContent() {
  const placement = NativeTabs.BottomAccessory.usePlacement();
  const words = useAccessoryWords();
  if (!words) return null;
  // The system's capsule is a little taller than the content, which would else sit at its top.
  return (
    <View style={styles.slot}>
      <AccessoryContent compact={placement === 'inline'} words={words} />
    </View>
  );
}

const styles = StyleSheet.create({ slot: { flex: 1, justifyContent: 'center' } });
