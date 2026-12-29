import { useClock, useToday } from '@citius/core/clock';
import { useAppTheme } from '@citius/ui';
import { Redirect, router, Stack, useFocusEffect, useIsFocused } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useCallback, useMemo, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { tabPressed } from '@/components/journeys/flight';
import { useHeldWhileCovered, usePhotoUnderStatusBar } from '@/components/journeys/status-bar';
import { statusBarStyleOver } from '@/components/status-veil';
import { type AccessoryTrip, TodayAccessory } from '@/components/today-accessory';
import { minuteOfDay, type PlanStep } from '@/features/plan/day-plan';
import { planSchedule } from '@/features/plan/plan-schedule';
import { inviteToResume } from '@/features/session/after-sign-in';
import { PENDING_INVITE_KEY, useCustomerSession } from '@/features/session/session';
import { todayStop } from '@/features/trips/accessory';
import { tripTimingText } from '@/features/trips/card-text';
import { featuredTrip } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';
import { useStoredValue } from '@/lib/app-store';
import { useJourneysData, useTripData } from '@/specimens/use-seeded-data';

const NO_STEPS: PlanStep[] = [];
/** What is left of a trip coming home goes at once, not only when the other tab has been drawn. */
const leavesJourneys = ({ route }: { route: { name: string } }) => ({ tabPress: () => tabPressed(route.name) });

/**
 * The trip the bar above the tabs shows: the one under way, with today's stop when the plan has it
 * (the trip's own query, which the trip screen shares), else which day it is. Null with no trip
 * under way, or signed out: before a trip its window on Journeys says when it starts.
 */
function useAccessoryTrip(enabled: boolean): AccessoryTrip | null {
  const i18n = useI18n();
  const today = useToday();
  const { trips } = useJourneysData();
  const featured = useMemo(() => (enabled ? featuredTrip(trips.data ?? [], today) : null), [enabled, today, trips.data]);
  const { trip } = useTripData(featured?.tripId);
  const detail = trip.data?.trip.tripId === featured?.tripId ? trip.data : null;
  const steps = useMemo(() => (detail ? planSchedule(detail.plan, detail.trip, today).steps : NO_STEPS), [detail, today]);
  // Read by the minute, drawn again only when the words change.
  const place = useClock('minute', (now) => todayStop(i18n, steps, today, minuteOfDay(now))?.place ?? null);
  const time = useClock('minute', (now) => todayStop(i18n, steps, today, minuteOfDay(now))?.time ?? null);
  if (!featured) return null;
  const { live, text } = tripTimingText(i18n, featured, today);
  if (!live) return null;
  const line = place ?? text;
  const at = time ? i18n.t('accessory.at', { time }) : null;
  const timing = i18n.t('accessory.today', { text: line });
  return {
    at,
    cover: featured.cover,
    heading: i18n.t('accessory.heading', { destination: featured.destination }),
    inline: `${featured.destination} · ${line}`,
    label: i18n.t('accessory.label', { destination: featured.destination, timing: [timing, at].filter(Boolean).join(' ') }),
    line,
    onPress: () => router.push({ params: { id: featured.tripId }, pathname: '/trip/[id]' }),
  };
}

/**
 * Traveller tabs, always labelled. Tabs never animate between each other. iOS draws the bar itself
 * and follows the phone's appearance, so it only takes the tint; Android's Material bar takes the
 * theme's colours, so it matches the screens in light and dark.
 *
 * On Android the bar is also told the scheme itself (`colorScheme`). Otherwise its night mode
 * comes from the Activity's configuration change, which this app's Activity does not receive on
 * Android 16 (see `color-scheme.ts` in @citius/ui). Without it, after a live switch to dark the
 * bar's background stayed light until a cold start, though its other colours followed. Connect's
 * bar, whose Activity hears the switch, follows: react-native-screens then switches the bar's own
 * Material theme and applies its appearance again. Given the scheme, this bar takes the same path.
 *
 * Every tab's page keeps its own room for the clock and the bar (`title-top.ts`). On iOS the tabs
 * would add theirs to a page's first scroll view too, though the page says `never`, and each
 * title started a whole status bar too low (`disableAutomaticContentInsets`). On Android the same
 * setting is what keeps pages clear of the bar, so there it stays.
 */
export default function CustomerTabs() {
  const theme = useAppTheme();
  const { t } = useI18n();
  const { gate } = useCustomerSession();
  const signedIn = gate.kind === 'signedIn';
  const [pendingInvite] = useStoredValue<string | null>(PENDING_INVITE_KEY, null);
  const resumed = useRef<string | null>(null);
  const accessory = useAccessoryTrip(signedIn);
  // Light icons while Journeys' cover photo (or its night band) is under the status bar, the
  // scheme's otherwise; held still while a trip or another screen covers the tabs, so it never
  // overrides that screen's own.
  const statusBarStyle = useHeldWhileCovered(statusBarStyleOver(usePhotoUnderStatusBar() ? 'photo' : 'paper', theme.scheme));
  const android = Platform.OS === 'android';
  // An invite still waiting when the traveller reaches Journeys opens, once (after-sign-in.ts).
  useFocusEffect(
    useCallback(() => {
      const token = inviteToResume({ pendingInvite, resumed: resumed.current, signedIn });
      if (!token) return;
      resumed.current = token;
      router.push({ params: { token }, pathname: '/invite' });
    }, [pendingInvite, signedIn])
  );
  const focused = useIsFocused();
  if (!signedIn) {
    return <Redirect href="/sign-in" />;
  }
  const tabs = (
    <NativeTabs
      backgroundColor={android ? theme.color.bar : undefined}
      iconColor={android ? { default: theme.color.quiet, selected: theme.color.chosen } : undefined}
      indicatorColor={android ? theme.color.fill : undefined}
      labelStyle={{ default: android ? { color: theme.color.quiet } : undefined, selected: { color: theme.color.chosen } }}
      labelVisibilityMode="labeled"
      rippleColor={android ? theme.color.fill : undefined}
      screenListeners={leavesJourneys}
      tintColor={theme.color.chosen}
      unstable_nativeProps={android ? { colorScheme: theme.scheme } : undefined}
    >
      {accessory ? (
        <NativeTabs.BottomAccessory>
          <TodayAccessory {...accessory} />
        </NativeTabs.BottomAccessory>
      ) : null}
      <NativeTabs.Trigger disableAutomaticContentInsets={!android} name="index">
        <NativeTabs.Trigger.Label>{t('tabs.journeys')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon md="flight_takeoff" sf="airplane" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger disableAutomaticContentInsets={!android} name="updates">
        <NativeTabs.Trigger.Label>{t('tabs.updates')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon md="campaign" sf="megaphone" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger disableAutomaticContentInsets={!android} name="me">
        <NativeTabs.Trigger.Label>{t('tabs.me')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon md="person" sf="person.crop.circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
  return (
    <>
      <Stack.Screen options={{ statusBarStyle }} />
      {/* A trip lies over the tabs with Journeys still there under it (`grownTripOptions`), and TalkBack
          would walk through the page into the bar. iOS takes what is covered off the screen itself.
          Never collapsed: while it hides nothing React Native would hang the native tabs beside this view,
          not in it, and take them off the window and put them back each time a trip opens and closes. */}
      {android ? (
        <View collapsable={false} importantForAccessibility={focused ? 'auto' : 'no-hide-descendants'} style={styles.fill} testID="tabs">
          {tabs}
        </View>
      ) : (
        tabs
      )}
    </>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
