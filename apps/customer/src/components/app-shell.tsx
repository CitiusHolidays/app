import { perfMark } from '@citius/core/perf';
import { customerThemes, face, useAppTheme, useSchemeTheme } from '@citius/ui';
import { type NativeStackNavigationOptions, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';

import { useLaunchDone } from '@/components/launch-curtain';
import { shellView } from '@/features/session/gate';
import { useCustomerSession } from '@/features/session/session';
import { useI18n } from '@/i18n/i18n';
import { SPECIMEN } from '@/lib/specimen';
import { useVariants } from '@/specimens/use-specimen';

/**
 * The trip grown from its card (variant "open" A). On Android it is a transparent modal: Android's
 * stack detaches the screen under an opaque one once it is covered, so the drag-back would shrink
 * the page over a bare window and, let go, wait for Journeys to be attached and drawn again (over a
 * second, blank). Presented as translucent, Journeys stays drawn under the trip, so the dragged
 * page shrinks over it and the card flies home at once. iOS keeps the plain stack: there a
 * transparent modal would present the plan and updates screens modally, without their headers.
 */
const GROWN_TRIP: NativeStackNavigationOptions = {
  animation: 'fade',
  animationDuration: 220,
  contentStyle: { backgroundColor: 'transparent' },
  gestureEnabled: false,
  headerShown: false,
  presentation: Platform.OS === 'android' ? 'transparentModal' : 'card',
};

/** Also the store's fallback, above the theme provider, so it reads the theme pair itself. */
export function Waiting() {
  const theme = useSchemeTheme(customerThemes);
  return (
    <View
      accessibilityLabel="Citius"
      style={{ alignItems: 'center', backgroundColor: theme.color.ground, flex: 1, justifyContent: 'center' }}
    >
      <ActivityIndicator color={theme.color.primary} />
    </View>
  );
}

/** The app's screens, behind the session gate (see `shellView` for when the loading screen shows). */
export function AppShell() {
  const { gate, signingOut } = useCustomerSession();
  const { t } = useI18n();
  const theme = useAppTheme();
  const launchDone = useLaunchDone();
  const variants = useVariants();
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
        contentStyle: { backgroundColor: theme.color.ground },
        headerBackButtonDisplayMode: 'minimal',
        headerShadowVisible: false,
        headerStyle: { backgroundColor: theme.color.ground },
        headerTintColor: theme.color.ink,
        headerTitleStyle: { ...face(theme, 'semibold'), fontSize: 17 },
        // Dark icons on the cream ground, light ones in dark mode. Every screen states its style:
        // one left unset falls back to whatever the last screen used (or light on Android).
        statusBarStyle: theme.scheme === 'dark' ? 'light' : 'dark',
      }}
    >
      {/* Open whether signed in or not: email links and invite links land here. */}
      <Stack.Screen name="sign-in" options={{ headerShown: false, statusBarStyle: 'light' }} />
      <Stack.Screen name="invite" options={{ headerShown: false }} />
      {/* The tabs redirect to sign-in themselves when signed out, so a cold start on "/" lands
          on sign-in rather than on the router's alphabetical fallback. */}
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Protected guard={signedIn} redirectTo="/sign-in">
        {/* The trip screen sets its own status bar: light over the photo, dark on the cream sheet.
            Grown from its card (variant "open" A), Journeys flies the card's photo up to the hero and
            the trip fades in over it, short, transparent and with its own drag-back in place of the
            edge swipe; pushed (B), it is the platform's push. */}
        <Stack.Screen name="trip/[id]/index" options={variants.open === 'A' ? GROWN_TRIP : { headerShown: false }} />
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
      {/* The design-system specimen, signed in or not: dev builds and EXPO_PUBLIC_SPECIMEN=1 only. */}
      <Stack.Protected guard={SPECIMEN}>
        <Stack.Screen name="dev/specimen" options={{ title: 'Specimen' }} />
      </Stack.Protected>
    </Stack>
  );
}
