import { useAppTheme } from '@citius/ui';
import { NativeTabs } from 'expo-router/native-tabs';

import { useVariant } from '@/features/specimens/variants';
import { NativeAccessoryContent } from '@/features/trips/native-accessory';
import { NATIVE_ACCESSORY } from '@/features/trips/accessory-metrics';
import { useAccessoryWords } from '@/features/trips/today-accessory';

/**
 * Tour manager tabs. Tabs never animate between each other. On iOS 26 the tab accessory (board
 * pick 01: next departure and the count, one tap from Headcount) is the system's own, on every tab.
 */
export default function StaffTabs() {
  const theme = useAppTheme();
  const accessory = useVariant('accessory');
  const words = useAccessoryWords();
  return (
    <NativeTabs labelVisibilityMode="labeled" labelStyle={{ selected: { color: theme.color.primary } }} tintColor={theme.color.primary}>
      {NATIVE_ACCESSORY && accessory === 'A' && words ? (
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
  );
}
