import { InstrumentSerif_400Regular } from '@expo-google-fonts/instrument-serif';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono';
import { ConvexAuthProvider } from '@citius/core/convex-auth';
import { perfMark } from '@citius/core/perf';
import { customerTheme, face, Text, ThemeProvider, themeForScript } from '@citius/ui';
import { useFonts } from 'expo-font';
import { Observe, ObserveRoot } from 'expo-observe';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useEffect, useMemo } from 'react';
import { ActivityIndicator, LogBox, Platform, View } from 'react-native';

import { AppErrorBoundary } from '@/components/error-boundary';
import { LaunchCurtain, useLaunchDone } from '@/components/launch-curtain';
import { CustomerSessionProvider, useCustomerSession } from '@/features/session/session';
import { I18nProvider, useI18n } from '@/i18n/i18n';
import { AppStoreProvider } from '@/lib/app-store';
import { clients } from '@/lib/clients';
import { useOnline } from '@/lib/network';
import { publicConfig } from '@/lib/env';

// A known React Native dev-only warning from native scroll animations; it has no effect in release.
LogBox.ignoreLogs(['Sending `onAnimatedValueUpdate` with no listeners registered']);

const ANDROID_FACES = {
  InstrumentSerif_400Regular,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  JetBrainsMono_500Medium,
};

void SplashScreen.preventAutoHideAsync().catch(() => undefined);
perfMark('customer', 'root-module');

// Launch and navigation timings go to EAS Observe. Route params can carry invite and sign-in
// tokens or trip ids, so they are stripped from exported navigation metrics.
Observe.configure({ integrations: { 'expo-router': { filteredParams: ['token', 'id', 'code'] } } });

function Waiting() {
  return (
    <View
      accessibilityLabel="Citius"
      style={{ alignItems: 'center', backgroundColor: customerTheme.color.ground, flex: 1, justifyContent: 'center' }}
    >
      <ActivityIndicator color={customerTheme.color.primary} />
    </View>
  );
}

function MissingConfiguration() {
  const { t } = useI18n();
  const launchDone = useLaunchDone();
  useEffect(launchDone, [launchDone]);
  return (
    <View style={{ backgroundColor: customerTheme.color.ground, flex: 1, gap: 12, justifyContent: 'center', padding: 24 }}>
      <Text accessibilityRole="header" variant="title">
        {t('config.missingTitle')}
      </Text>
      <Text>{t('config.missingBody', { names: publicConfig.ok ? '' : publicConfig.missing.join(', ') })}</Text>
    </View>
  );
}

/** The theme follows the chosen language's script: Indic scripts get taller lines. */
function ScriptTheme({ children }: { children: ReactNode }) {
  const { language } = useI18n();
  const theme = useMemo(() => themeForScript(customerTheme, language.script), [language.script]);
  return <ThemeProvider theme={theme}>{children}</ThemeProvider>;
}

function Shell() {
  const { gate } = useCustomerSession();
  const { t } = useI18n();
  const launchDone = useLaunchDone();
  useEffect(() => {
    if (gate.kind !== 'loading') {
      perfMark('customer', 'gate-resolved');
      launchDone();
    }
  }, [gate.kind, launchDone]);
  if (gate.kind === 'loading') {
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

function GuardedShell() {
  const { signOut } = useCustomerSession();
  return (
    <AppErrorBoundary onSignOut={signOut}>
      <Shell />
    </AppErrorBoundary>
  );
}

/** Convex signed in with Better Auth; it signs in again when the phone reconnects. */
function ConvexAuth({ children, clients: app }: { children: ReactNode; clients: NonNullable<typeof clients> }) {
  const online = useOnline();
  return (
    <ConvexAuthProvider authClient={app.auth} client={app.convex} online={online}>
      {children}
    </ConvexAuthProvider>
  );
}

function RootLayout() {
  // iOS uses Apple's system faces. Elsewhere the splash stays up until the bundled faces are
  // ready; a font error falls back to system type.
  const [fontsLoaded, fontError] = useFonts(Platform.OS === 'ios' ? {} : ANDROID_FACES);
  if (!fontsLoaded && !fontError) {
    return null;
  }
  return (
    <LaunchCurtain>
      {/* Mounted first, so the loading screen's light status bar wins while it is up. */}
      <StatusBar style="dark" />
      <AppStoreProvider fallback={<Waiting />}>
        <I18nProvider>
          <ScriptTheme>
            {clients ? (
              <ConvexAuth clients={clients}>
                <CustomerSessionProvider>
                  <GuardedShell />
                </CustomerSessionProvider>
              </ConvexAuth>
            ) : (
              <MissingConfiguration />
            )}
          </ScriptTheme>
        </I18nProvider>
      </AppStoreProvider>
    </LaunchCurtain>
  );
}

export default ObserveRoot.wrap(RootLayout);
