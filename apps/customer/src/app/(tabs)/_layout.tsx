import { useAppTheme } from '@citius/ui';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useCallback, useRef } from 'react';

import { inviteToResume } from '@/features/session/after-sign-in';
import { PENDING_INVITE_KEY, useCustomerSession } from '@/features/session/session';
import { useI18n } from '@/i18n/i18n';
import { useStoredValue } from '@/lib/app-store';

/** Traveller tabs, always labelled. Tabs never animate between each other. */
export default function CustomerTabs() {
  const theme = useAppTheme();
  const { t } = useI18n();
  const { gate } = useCustomerSession();
  const signedIn = gate.kind === 'signedIn';
  const [pendingInvite] = useStoredValue<string | null>(PENDING_INVITE_KEY, null);
  const resumed = useRef<string | null>(null);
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
    <NativeTabs labelStyle={{ selected: { color: theme.color.primary } }} labelVisibilityMode="labeled" tintColor={theme.color.primary}>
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
  );
}
