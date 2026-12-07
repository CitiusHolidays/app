import { NativeTabs } from 'expo-router/native-tabs';

import { AccessoryContent, useAccessoryWords } from './today-accessory';

/**
 * The tab accessory as iOS 26's own bottom accessory: the full capsule when it stands above the
 * bar, one line when the bar shrinks and it sits inline.
 */
export function NativeAccessoryContent() {
  const placement = NativeTabs.BottomAccessory.usePlacement();
  const words = useAccessoryWords();
  if (!words) return null;
  return <AccessoryContent compact={placement === 'inline'} words={words} />;
}
