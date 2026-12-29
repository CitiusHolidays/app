import { ConvexAuthProvider } from '@citius/core/convex-auth';
import { perfMark } from '@citius/core/perf';
import {
  customerThemes,
  refreshColorScheme,
  Text,
  ThemeProvider,
  themeForScript,
  useAppFonts,
  useAppTheme,
  useSchemeTheme,
} from '@citius/ui';
import { useLocales } from 'expo-localization';
import { Observe, ObserveRoot } from 'expo-observe';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useEffect, useMemo } from 'react';
import { LogBox, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AppShell, Waiting } from '@/components/app-shell';
import { AppErrorBoundary } from '@/components/error-boundary';
import { FingersHeard } from '@/components/journeys/fingers-heard';
import { LaunchCurtain, useLaunchDone, useLaunchShown } from '@/components/launch-curtain';
import { ChecklistRuntime } from '@/features/checklist/runtime';
import { CustomerSessionProvider, useCustomerSession } from '@/features/session/session';
import { ConsentRuntime } from '@/features/trips/consent-runtime';
import { I18nProvider, useI18n } from '@/i18n/i18n';
import { AppStoreProvider } from '@/lib/app-store';
import { startAppStore } from '@/lib/app-store-boot';
import { clients } from '@/lib/clients';
import { useOnline } from '@/lib/network';
import { publicConfig } from '@/lib/env';
import { readStoredSessionAtBoot } from '@/lib/stored-session';

// A known React Native dev-only warning from native scroll animations; it has no effect in release.
LogBox.ignoreLogs(['Sending `onAnimatedValueUpdate` with no listeners registered']);

void SplashScreen.preventAutoHideAsync().catch(() => undefined);
perfMark('customer', 'root-module');

// Started while the rest of the app's code loads, not after the first render: the encrypted store
// opens and reads the first screen's keys in one go, and the session cookie is read alongside, so
// the first screen renders once, already knowing who is signed in and what is saved.
const appStore = startAppStore([readStoredSessionAtBoot()]);

// Launch and navigation timings go to EAS Observe. Route params can carry invite and sign-in
// tokens or trip ids, so they are stripped from exported navigation metrics.
Observe.configure({ integrations: { 'expo-router': { filteredParams: ['token', 'id', 'code'] } } });

function MissingConfiguration() {
  const { t } = useI18n();
  const launchDone = useLaunchDone();
  const theme = useAppTheme();
  useEffect(launchDone, [launchDone]);
  return (
    <View style={{ backgroundColor: theme.color.paper, flex: 1, gap: 12, justifyContent: 'center', padding: 24 }}>
      <Text accessibilityRole="header" variant="title">
        {t('config.missingTitle')}
      </Text>
      <Text>{t('config.missingBody')}</Text>
      {__DEV__ && !publicConfig.ok ? <Text>{`.env.local: ${publicConfig.missing.join(', ')}`}</Text> : null}
    </View>
  );
}

/** The theme follows the phone's appearance and the chosen language's script (Indic scripts get taller lines). */
function ScriptTheme({ children }: { children: ReactNode }) {
  const { language } = useI18n();
  const base = useSchemeTheme(customerThemes);
  const theme = useMemo(() => themeForScript(base, language.script), [base, language.script]);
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

/** The store's screens: the language, its script's theme, then the session and the app. */
function StoredApp() {
  return (
    <AppStoreProvider fallback={<Waiting />} store={appStore}>
      <I18nProvider>
        <ScriptTheme>
          {clients ? (
            <CustomerSessionProvider>
              {/* Beside the screens, not inside them: it also takes the reminders away at sign-out. */}
              <ChecklistRuntime />
              <ConsentRuntime />
              <GuardedShell />
            </CustomerSessionProvider>
          ) : (
            <MissingConfiguration />
          )}
        </ScriptTheme>
      </I18nProvider>
    </AppStoreProvider>
  );
}

/**
 * Dark status icons on light grounds, light ones in dark mode; and the window behind every screen
 * in the scheme's ground, so a transition, a sheet or the keyboard never flashes white in the dark
 * (or night in the light).
 */
function SchemeChrome() {
  const theme = useSchemeTheme(customerThemes);
  // Android tells expo-localization about every configuration change, the switch to dark or light
  // included, from the Application itself; React Native's own word comes through the Activity, and
  // on Android 16 this app's theme never moved with it. Each one is a reason to ask the phone again.
  const locales = useLocales();
  useEffect(() => {
    refreshColorScheme();
  }, [locales]);
  // Only once the launch screen has left: on iOS the call waits for the main thread, which is busy
  // drawing the first screen, and Expo runs every module's async calls one at a time, so during the
  // launch it would hold the store's and the session's reads behind it. Until then the launch
  // screen covers the window: on iOS it already has the last launch's ground (expo-system-ui
  // restores it at start-up); on Android it has the theme's own background, which expo-system-ui
  // saves but does not restore.
  const shown = useLaunchShown();
  useEffect(() => {
    if (!shown) return;
    SystemUI.setBackgroundColorAsync(theme.color.paper).catch(() => undefined);
  }, [shown, theme.color.paper]);
  return <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />;
}

function RootLayout() {
  // Native builds carry their faces from the first frame; only the web preview loads them.
  const fontsReady = useAppFonts();
  if (!fontsReady) {
    return null;
  }
  // The gesture root: the trip's drag-back (board pick 33) runs its pan on the UI thread from here.
  return (
    <GestureHandlerRootView style={styles.root}>
    <FingersHeard>
    <LaunchCurtain>
      {/* Mounted first, so the loading screen's light status bar wins while it is up. */}
      <SchemeChrome />
      {/* Auth sits above the store (as in Connect), so the session check starts while the store opens. */}
      {clients ? (
        <ConvexAuth clients={clients}>
          <StoredApp />
        </ConvexAuth>
      ) : (
        <StoredApp />
      )}
    </LaunchCurtain>
    </FingersHeard>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });

export default ObserveRoot.wrap(RootLayout);
