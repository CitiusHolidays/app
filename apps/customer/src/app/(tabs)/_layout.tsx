import { useToday } from '@citius/core/clock';
import { useAppTheme } from '@citius/ui';
import { Redirect, router, Stack, useFocusEffect } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useCallback, useMemo, useRef } from 'react';
import { Platform } from 'react-native';

import { useHeldWhileCovered, usePhotoUnderStatusBar } from '@/components/journeys/status-bar';
import { statusBarStyleOver } from '@/components/status-veil';
import { type AccessoryTrip, TodayAccessory } from '@/components/today-accessory';
import { inviteToResume } from '@/features/session/after-sign-in';
import { PENDING_INVITE_KEY, useCustomerSession } from '@/features/session/session';
import { todayStop } from '@/features/trips/accessory';
import { tripTimingText } from '@/features/trips/card-text';
import { featuredTrip } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';
import { useStoredValue } from '@/lib/app-store';
import { useJourneysData, useTripData } from '@/specimens/use-seeded-data';

/**
 * The trip the accessory shows: the one under way or next, with today's stop when the plan has
 * it (the trip's own query, which the trip screen shares), else when it starts. Null without one,
 * or signed out.
 */
function useAccessoryTrip(enabled: boolean): AccessoryTrip | null {
  const i18n = useI18n();
  const today = useToday();
  const { trips } = useJourneysData();
  const featured = useMemo(() => (enabled ? featuredTrip(trips.data ?? [], today) : null), [enabled, today, trips.data]);
  const { trip } = useTripData(featured?.tripId);
  if (!featured) return null;
  const { live, stage, text } = tripTimingText(i18n, featured, today);
  const plan = trip.data?.trip.tripId === featured.tripId ? (trip.data.plan?.content ?? '') : '';
  const stop = todayStop(plan, featured.travelStartDate ?? '', featured.travelEndDate ?? '', stage.phase, today);
  const timing = stop ? i18n.t('accessory.today', { text: stop }) : text;
  return {
    cover: featured.cover,
    heading: stop ? i18n.t('accessory.heading', { destination: featured.destination }) : featured.destination,
    inline: `${featured.destination} · ${timing}`,
    label: i18n.t('accessory.label', { destination: featured.destination, timing }),
    line: stop ?? text,
    live,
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
  if (!signedIn) {
    return <Redirect href="/sign-in" />;
  }
  return (
    <>
      <Stack.Screen options={{ statusBarStyle }} />
      <NativeTabs
        backgroundColor={android ? theme.color.card : undefined}
        iconColor={android ? { default: theme.color.muted, selected: theme.color.primary } : undefined}
        indicatorColor={android ? theme.color.accentSoft : undefined}
        labelStyle={{ default: android ? { color: theme.color.muted } : undefined, selected: { color: theme.color.primary } }}
        labelVisibilityMode="labeled"
        rippleColor={android ? theme.color.accentSoft : undefined}
        tintColor={theme.color.primary}
        unstable_nativeProps={android ? { colorScheme: theme.scheme } : undefined}
      >
        {accessory ? (
          <NativeTabs.BottomAccessory>
            <TodayAccessory {...accessory} />
          </NativeTabs.BottomAccessory>
        ) : null}
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Label>{t('tabs.journeys')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon md="flight_takeoff" sf="airplane" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="updates">
          <NativeTabs.Trigger.Label>{t('tabs.updates')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon md="campaign" sf="megaphone" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="me">
          <NativeTabs.Trigger.Label>{t('tabs.me')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon md="person" sf="person.crop.circle" />
        </NativeTabs.Trigger>
      </NativeTabs>
    </>
  );
}
