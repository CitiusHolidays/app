import { perfMark } from '@citius/core/perf';
import { customerThemes, DelayedSpinner, face, stackMotion, useAppTheme, useReducedMotion, useSchemeTheme } from '@citius/ui';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';

import { flownThrough, journeysTakes } from '@/components/journeys/flight';
import { FlightOverlay } from '@/components/journeys/flight-overlay';
import { grownTripOptions, leavingColdTrip } from '@/components/journeys/grown-trip';
import { signInOptions } from '@/components/sign-in-options';
import { useLaunchDone, useLaunchShown } from '@/components/launch-curtain';
import { shellView } from '@/features/session/gate';
import { useCustomerSession } from '@/features/session/session';
import { useI18n } from '@/i18n/i18n';
import { SPECIMEN } from '@/lib/specimen';

/** Also the store's fallback, above the theme provider, so it reads the theme pair itself. */
export function Waiting() {
  const theme = useSchemeTheme(customerThemes);
  return (
    <View
      accessibilityLabel="Citius"
      style={{ alignItems: 'center', backgroundColor: theme.color.paper, flex: 1, justifyContent: 'center' }}
    >
      <DelayedSpinner color={theme.color.link} />
    </View>
  );
}

/** iOS gives the tabs no touch before it has ended the change of page back to them. */
const TABS_BACK = { transitionEnd: ({ data }: { data: { closing: boolean } }) => (data.closing ? undefined : journeysTakes()) };

/** The app's screens, behind the session gate (see `shellView` for when the loading screen shows). */
export function AppShell() {
  const { gate, signingOut } = useCustomerSession();
  const { t } = useI18n();
  const theme = useAppTheme();
  const launchDone = useLaunchDone();
  const launching = !useLaunchShown();
  // Under reduced motion every push and pop cross-fades.
  const reduced = useReducedMotion();
  const [shownBefore, setShownBefore] = useState(false);
  // Remembered from the last render (React's "previous value" pattern), not from an effect.
  if (!shownBefore && gate.kind !== 'loading') setShownBefore(true);
  useEffect(() => {
    if (gate.kind !== 'loading') {
      perfMark('customer', 'gate-resolved');
      // Signed out, the first screen is sign-in, led by its photograph: the launch waits for it to
      // be drawn, so the splash leaves onto the photo (F14).
      launchDone(gate.kind === 'signedOut' ? 'paint' : undefined);
    }
  }, [gate.kind, launchDone]);
  if (shellView({ gate, shownBefore, signingOut }) === 'loading') {
    return <Waiting />;
  }
  const signedIn = gate.kind === 'signedIn';
  return (
    <>
      <Stack
        screenOptions={{
          contentStyle: { backgroundColor: theme.color.paper },
          headerBackButtonDisplayMode: 'minimal',
          headerShadowVisible: false,
          headerStyle: { backgroundColor: theme.color.paper },
          headerTintColor: theme.color.ink,
          headerTitleStyle: { ...face(theme, 'display'), fontSize: theme.type.section.fontSize },
          // Dark icons on the paper, light ones in dark mode. Every screen states its style:
          // one left unset falls back to whatever the last screen used (or light on Android).
          statusBarStyle: theme.scheme === 'dark' ? 'light' : 'dark',
          ...stackMotion(reduced),
          // Else iOS draws the back button's glass for light mode, a grey disc with a black arrow at night.
          headerUserInterfaceStyle: theme.scheme,
        }}
      >
        {/* Open whether signed in or not: email links and invite links land here. */}
        <Stack.Screen name="sign-in" options={signInOptions(launching)} />
        <Stack.Screen name="invite" options={{ headerShown: false }} />
        {/* The tabs redirect to sign-in themselves when signed out, so a cold start on "/" lands
            on sign-in rather than on the router's alphabetical fallback. */}
        <Stack.Screen listeners={TABS_BACK} name="(tabs)" options={() => ({ headerShown: false, ...(leavingColdTrip() ? { animation: 'fade' } : null) })} />
        <Stack.Protected guard={signedIn} redirectTo="/sign-in">
          {/* The trip screen sets its own status bar: light over the photo, the scheme's on the sheet.
              Opened through its Journeys window it comes in under the layer over the app, with no
              animation of its own; any other way it fades (see `grownTripOptions`). */}
          <Stack.Screen name="trip/[id]/index" options={({ route }) => grownTripOptions(Platform.OS, flownThrough((route.params as { id?: string } | undefined)?.id))} />
          <Stack.Screen name="trip/[id]/plan" options={{ title: t('trip.plan') }} />
          <Stack.Screen name="trip/[id]/updates" options={{ title: t('trip.updates') }} />
          <Stack.Screen name="trip/[id]/checklist" options={{ headerShown: false }} />
          {/* Its own way back stands beside the trip's window. */}
          <Stack.Screen name="trip/[id]/feedback" options={{ headerShown: false }} />
          <Stack.Screen name="trip/[id]/about" options={{ headerShown: false }} />
          {/* A short interruption (paste a link): the platform's own sheet on iOS, with its grabber and
              drag-to-dismiss; Android form sheets cannot carry a header, so it stays a modal there. */}
          <Stack.Screen
            name="invite-entry"
            options={
              Platform.OS === 'ios'
                ? { presentation: 'formSheet', sheetAllowedDetents: [0.62, 0.95], sheetGrabberVisible: true, title: t('pass.entryTitle') }
                : { presentation: 'modal', title: t('pass.entryTitle') }
            }
          />
          <Stack.Screen name="language" options={{ title: t('language.title') }} />
          <Stack.Screen name="delete-account" options={{ title: t('delete.title') }} />
          <Stack.Screen name="licences" options={{ title: t('licences.title') }} />
        </Stack.Protected>
        <Stack.Screen name="+not-found" options={{ animation: 'none', headerShown: false }} />
        {/* The design-system specimen, signed in or not: dev builds and EXPO_PUBLIC_SPECIMEN=1 only. */}
        <Stack.Protected guard={SPECIMEN}>
          <Stack.Screen name="dev/specimen" options={{ title: 'Specimen' }} />
        </Stack.Protected>
      </Stack>
      {signedIn ? <FlightOverlay /> : null}
    </>
  );
}
