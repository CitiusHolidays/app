import { perfMark } from '@citius/core/perf';
import { customerTheme, face } from '@citius/ui';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';

import { useLaunchDone } from '@/components/launch-curtain';
import { shellView } from '@/features/session/gate';
import { useCustomerSession } from '@/features/session/session';
import { useI18n } from '@/i18n/i18n';

export function Waiting() {
  return (
    <View
      accessibilityLabel="Citius"
      style={{ alignItems: 'center', backgroundColor: customerTheme.color.ground, flex: 1, justifyContent: 'center' }}
    >
      <ActivityIndicator color={customerTheme.color.primary} />
    </View>
  );
}

/** The app's screens, behind the session gate (see `shellView` for when the loading screen shows). */
export function AppShell() {
  const { gate, signingOut } = useCustomerSession();
  const { t } = useI18n();
  const launchDone = useLaunchDone();
  const [shownBefore, setShownBefore] = useState(false);
  // Remembered from the last render (React's "previous value" pattern), not from an effect.
  if (!shownBefore && gate.kind !== 'loading') setShownBefore(true);
  useEffect(() => {
    if (gate.kind !== 'loading') {
      perfMark('customer', 'gate-resolved');
      launchDone();
    }
  }, [gate.kind, launchDone]);
  if (shellView({ gate, shownBefore, signingOut }) === 'loading') {
    return <Waiting />;
  }
  const signedIn = gate.kind === 'signedIn';
  return (
    <Stack
      screenOptions={{
        contentStyle: { backgroundColor: customerTheme.color.ground },
        headerBackButtonDisplayMode: 'minimal',
        headerShadowVisible: false,
        headerStyle: { backgroundColor: customerTheme.color.ground },
        headerTintColor: customerTheme.color.ink,
        headerTitleStyle: { ...face(customerTheme, 'semibold'), fontSize: 17 },
        // Dark icons on the cream ground. Every screen states its style: one left unset falls
        // back to whatever the last screen used (or light on Android), so 'light' would stick.
        statusBarStyle: 'dark',
      }}
    >
      {/* Open whether signed in or not: email links and invite links land here. */}
      <Stack.Screen name="sign-in" options={{ headerShown: false, statusBarStyle: 'light' }} />
      <Stack.Screen name="invite" options={{ headerShown: false }} />
      {/* The tabs redirect to sign-in themselves when signed out, so a cold start on "/" lands
          on sign-in rather than on the router's alphabetical fallback. */}
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Protected guard={signedIn} redirectTo="/sign-in">
        {/* The trip screen sets its own status bar: light over the photo, dark on the cream sheet. */}
        <Stack.Screen name="trip/[id]/index" options={{ headerShown: false }} />
        <Stack.Screen name="trip/[id]/plan" options={{ title: t('trip.plan') }} />
        <Stack.Screen name="trip/[id]/updates" options={{ title: t('trip.updates') }} />
        {/* A short interruption (paste a link): the platform's own sheet on iOS, with its grabber and
            drag-to-dismiss; Android form sheets cannot carry a header, so it stays a modal there. */}
        <Stack.Screen
          name="invite-entry"
          options={
            Platform.OS === 'ios'
              ? { presentation: 'formSheet', sheetAllowedDetents: [0.62, 0.95], sheetGrabberVisible: true, title: t('invite.enterTitle') }
              : { presentation: 'modal', title: t('invite.enterTitle') }
          }
        />
        <Stack.Screen name="language" options={{ title: t('language.title') }} />
        <Stack.Screen name="delete-account" options={{ title: t('delete.title') }} />
      </Stack.Protected>
    </Stack>
  );
}
