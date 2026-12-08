import { useToday } from '@citius/core/clock';
import { useAppTheme } from '@citius/ui';
import { Redirect, router, Stack, useFocusEffect } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useCallback, useMemo, useRef } from 'react';

import { usePhotoUnderStatusBar } from '@/components/journeys/status-bar';
import { type AccessoryTrip, TodayAccessory } from '@/components/today-accessory';
import { inviteToResume } from '@/features/session/after-sign-in';
import { PENDING_INVITE_KEY, useCustomerSession } from '@/features/session/session';
import { todayStop } from '@/features/trips/accessory';
import { tripTimingText } from '@/features/trips/card-text';
import { featuredTrip } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';
import { useStoredValue } from '@/lib/app-store';
import { useJourneysData, useTripData } from '@/specimens/use-seeded-data';
import { useVariants } from '@/specimens/use-specimen';

/**
 * The trip the accessory shows: the one under way or next, with today's stop when the plan has
 * it (the trip's own query, which the trip screen shares), else when it starts. Null without one.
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
  const line = stop ? i18n.t('accessory.today', { text: stop }) : text;
  return {
    destination: featured.destination,
    label: i18n.t('accessory.label', { destination: featured.destination, timing: line }),
    line,
    live,
    onPress: () => router.push({ params: { id: featured.tripId }, pathname: '/trip/[id]' }),
  };
}

/** Traveller tabs, always labelled. Tabs never animate between each other. */
export default function CustomerTabs() {
  const theme = useAppTheme();
  const { t } = useI18n();
  const { gate } = useCustomerSession();
  const signedIn = gate.kind === 'signedIn';
  const [pendingInvite] = useStoredValue<string | null>(PENDING_INVITE_KEY, null);
  const resumed = useRef<string | null>(null);
  const variants = useVariants();
  const accessory = useAccessoryTrip(signedIn && variants.accessory === 'A');
  // Light icons while Journeys' cover photo is under the status bar (layout C), the scheme's otherwise.
  const photoUnder = usePhotoUnderStatusBar();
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
    <Stack.Screen options={{ statusBarStyle: photoUnder || theme.scheme === 'dark' ? 'light' : 'dark' }} />
    <NativeTabs labelStyle={{ selected: { color: theme.color.primary } }} labelVisibilityMode="labeled" tintColor={theme.color.primary}>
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
