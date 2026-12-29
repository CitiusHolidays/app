import { space, useAppTheme } from '@citius/ui';
import { usePathname } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useDockedHeight } from '@/lib/bottom-chrome';

import { accessoryHeight } from './accessory-metrics';
import { AccessoryContent, useAccessoryWords } from './today-accessory';

/** The tabs' own paths: the bar shows on these. Any other screen covers it. */
const TABS = new Set(['/', '/expenses', '/inbox', '/me', '/trip']);

/**
 * The tab accessory as iOS 26's own bottom accessory: the full capsule when it stands above the
 * bar, one line when the bar shrinks and it sits inline. The system keeps one of each and shows the
 * one in use, so the full one alone says how much room a toast must leave (`useDockedHeight`), at
 * the height the system gave it, on every tab.
 *
 * It lies on its own solid ground, over the whole of the system's glass: Liquid Glass takes on what
 * scrolls beneath it, and over Today's navy panel the small line measured 2.2:1.
 */
export function NativeAccessoryContent() {
  const theme = useAppTheme();
  const placement = NativeTabs.BottomAccessory.usePlacement();
  const words = useAccessoryWords();
  const onTab = TABS.has(usePathname());
  const [height, setHeight] = useState(() => accessoryHeight(1));
  const inline = placement === 'inline';
  useDockedHeight(height + space.sm, Boolean(words) && onTab && !inline);
  if (!words) return null;
  // The system's capsule is a little taller than the content, which would else sit at its top.
  return (
    <View onLayout={(event) => setHeight(Math.ceil(event.nativeEvent.layout.height))} style={[styles.slot, { backgroundColor: theme.color.bar, borderRadius: theme.radius.pill }]} testID="accessory-slot">
      <AccessoryContent compact={inline} native words={words} />
    </View>
  );
}

const styles = StyleSheet.create({ slot: { flex: 1, justifyContent: 'center' } });
