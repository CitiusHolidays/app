import { useAppTheme } from '@citius/ui';
import { NativeTabs } from 'expo-router/native-tabs';
import { Platform } from 'react-native';

import { CoveredScreen } from '@/components/covered-screen';
import { NativeAccessoryContent } from '@/features/trips/native-accessory';
import { NATIVE_ACCESSORY } from '@/features/trips/accessory-metrics';
import { useAccessoryWords } from '@/features/trips/today-accessory';

/**
 * Tour manager tabs. Tabs never animate between each other. On iOS 26 the tab accessory (board
 * pick 01: next departure and the count, one tap from Headcount) is the system's own, on every tab.
 * iOS draws the bar itself and follows the phone's appearance, so it only takes the tint; Android's
 * Material bar takes the theme's colours, so it matches the screens in light and dark. While the
 * Android passport viewer is over the tabs, they leave TalkBack's reach (`CoveredScreen`).
 */
export default function StaffTabs() {
  const theme = useAppTheme();
  const words = useAccessoryWords();
  const android = Platform.OS === 'android';
  return (
    <CoveredScreen>
      <NativeTabs
      backgroundColor={android ? theme.color.card : undefined}
      iconColor={android ? { default: theme.color.muted, selected: theme.color.primary } : undefined}
      indicatorColor={android ? theme.color.accentSoft : undefined}
      labelStyle={{ default: android ? { color: theme.color.muted } : undefined, selected: { color: theme.color.primary } }}
      labelVisibilityMode="labeled"
      rippleColor={android ? theme.color.accentSoft : undefined}
      tintColor={theme.color.primary}
    >
      {NATIVE_ACCESSORY && words ? (
        <NativeTabs.BottomAccessory>
          <NativeAccessoryContent />
        </NativeTabs.BottomAccessory>
      ) : null}
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon md="today" sf="sun.max" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="trip">
        <NativeTabs.Trigger.Label>Trip</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon md="luggage" sf="suitcase" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="expenses">
        <NativeTabs.Trigger.Label>Expenses</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon md="receipt_long" sf="doc.text" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="inbox">
        <NativeTabs.Trigger.Label>Inbox</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon md="inbox" sf="tray" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="me">
        <NativeTabs.Trigger.Label>Me</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon md="person" sf="person.crop.circle" />
      </NativeTabs.Trigger>
      </NativeTabs>
    </CoveredScreen>
  );
}
