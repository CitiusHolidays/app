import { InstrumentSerif_400Regular } from '@expo-google-fonts/instrument-serif';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono';
import { ConvexAuthProvider } from '@citius/core/convex-auth';
import { perfMark } from '@citius/core/perf';
import { customerTheme, Text, ThemeProvider, themeForScript } from '@citius/ui';
import { useFonts } from 'expo-font';
import { Observe, ObserveRoot } from 'expo-observe';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useEffect, useMemo } from 'react';
import { LogBox, Platform, View } from 'react-native';

import { AppShell, Waiting } from '@/components/app-shell';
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

function GuardedShell() {
  const { signOut } = useCustomerSession();
  return (
    <AppErrorBoundary onSignOut={signOut}>
      <AppShell />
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
