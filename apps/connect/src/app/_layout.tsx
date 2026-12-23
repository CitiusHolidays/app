import { ConvexAuthProvider } from '@citius/core/convex-auth';
import { perfMark } from '@citius/core/perf';
import { Observe, ObserveRoot } from 'expo-observe';
import {
  Button,
  DelayedSpinner,
  MessageScreen,
  stackMotion,
  staffThemes,
  Text,
  ThemeProvider,
  useAppFonts,
  useAppTheme,
  useReducedMotion,
  useSchemeTheme,
} from '@citius/ui';
import { Image } from 'expo-image';
import { type ErrorBoundaryProps, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useEffect } from 'react';
import { LogBox, Platform, StyleSheet, View } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { AppErrorBoundary } from '@/components/error-boundary';
import { OutboxProvider } from '@/features/expenses/outbox-context';
import { FieldSyncProvider } from '@/features/field-sync/field-sync-context';
import { StaffSessionProvider, useStaffSession } from '@/features/gate/session';
import { StillConnecting } from '@/features/gate/still-connecting';
import { TripsProvider } from '@/features/trips/trips-context';
import { AppStoreProvider } from '@/lib/app-store';
import { clients } from '@/lib/clients';
import { FIRST_PAINT_LIMIT_MS, revealApp, useLaunchGone } from '@/lib/launch';
import { useOnline } from '@/lib/network';
import { publicConfig } from '@/lib/env';
import { headerOptions } from '@/lib/header-options';
import { composeOptions, passportOptions } from '@/lib/sheet-options';
import { logEvent } from '@/lib/safe-log';
import { SPECIMEN } from '@/lib/specimen';
import { ToastProvider } from '@/lib/toast';

// A known React Native dev-only warning from native scroll animations; it has no effect in release.
LogBox.ignoreLogs(['Sending `onAnimatedValueUpdate` with no listeners registered']);

void SplashScreen.preventAutoHideAsync();
perfMark('connect', 'root-module');

// Launch and navigation timings go to EAS Observe. Route params can carry traveller and trip ids,
// so they are stripped from exported navigation metrics.
Observe.configure({ integrations: { 'expo-router': { filteredParams: ['token', 'id', 'code'] } } });

/** The native splash's mark, 160 pt wide; drawn in React on the same navy (app.json). */
const splashMark = require('@/assets/images/splash-icon.png');

/**
 * What shows while the session is worked out: the launch splash itself, so the hand-off from the
 * native splash (or a later wait, such as signing out) shows no light screen in either scheme.
 * A long wait adds a spinner under the mark after 300 ms.
 */
function Waiting() {
  const theme = useAppTheme();
  return (
    <View accessibilityLabel="Loading Citius Connect" style={[styles.launch, { backgroundColor: theme.color.navy }]}>
      <StatusBar style="light" />
      <Image accessible={false} contentFit="contain" source={splashMark} style={styles.launchMark} />
      <View style={styles.launchSpinner}>
        <DelayedSpinner color={theme.color.light} />
      </View>
    </View>
  );
}

function MissingConfiguration() {
  const theme = useAppTheme();
  useEffect(revealApp, []);
  return (
    <View style={{ backgroundColor: theme.color.paper, flex: 1, gap: 12, justifyContent: 'center', padding: 24 }}>
      <Text accessibilityRole="header" variant="title">
        Citius Connect is not configured
      </Text>
      <Text variant="secondary">
        This build has no backend address. Set {publicConfig.ok ? '' : publicConfig.missing.join(' and ')} in .env.local and
        restart the bundler.
      </Text>
    </View>
  );
}

/**
 * An error above the app's own boundary (a provider failing as the app starts), brought out from
 * under the launch splash. It says what the app's own error screen says, without Expo Router's raw
 * error text. No session is known here, so there is no Sign out.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const theme = useSchemeTheme(staffThemes);
  useEffect(revealApp, []);
  useEffect(() => logEvent('app.start-failed', error), [error]);
  return (
    <ThemeProvider theme={theme}>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <MessageScreen
        actions={<Button label="Try again" onPress={() => void retry()} />}
        icon={{ ios: 'exclamationmark.triangle', md: 'warning' }}
        text="Citius Connect could not open. Nothing saved on this phone has been deleted."
        title="Something went wrong"
      />
    </ThemeProvider>
  );
}

/** Trip data, the expense outbox and the field sync queue exist only for a verified tour manager. */
function StaffData({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  if (!enabled) {
    return children;
  }
  return (
    <TripsProvider>
      <OutboxProvider>
        <FieldSyncProvider>
          <ToastProvider>{children}</ToastProvider>
        </FieldSyncProvider>
      </OutboxProvider>
    </TripsProvider>
  );
}

function Shell() {
  const { gate } = useStaffSession();
  const theme = useAppTheme();
  // Under reduced motion every push and pop cross-fades (screens that set their own animation too).
  const reduced = useReducedMotion();
  useEffect(() => {
    if (gate.kind === 'loading') return;
    perfMark('connect', 'gate-resolved');
    // Signed out, the first screen is sign-in, led by its photo: sign-in takes the splash away once
    // the photo is drawn (an earlier hide leaves the splash onto the screen it replaces). This only
    // makes sure a photo that never reports in cannot hold the splash.
    if (gate.kind !== 'signedOut') return revealApp();
    const limit = setTimeout(revealApp, FIRST_PAINT_LIMIT_MS);
    return () => clearTimeout(limit);
  }, [gate.kind]);
  if (gate.kind === 'loading') {
    return <Waiting />;
  }
  if (gate.kind === 'stalled') {
    return <StillConnecting />;
  }
  const staff = gate.kind === 'staff';
  return (
    <StaffData enabled={staff}>
      <Stack
        screenOptions={{
          contentStyle: { backgroundColor: theme.color.paper },
          headerBackButtonDisplayMode: 'minimal',
          ...headerOptions(theme),
          ...stackMotion(reduced),
        }}
      >
        <Stack.Protected guard={gate.kind === 'signedOut'}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={gate.kind === 'notStaff'}>
          <Stack.Screen name="not-staff" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={gate.kind === 'notTourManager'}>
          <Stack.Screen name="not-tour-manager" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={staff}>
          <Stack.Screen name="(app)" options={{ headerShown: false }} />
          <Stack.Screen name="headcount" options={{ title: 'Headcount' }} />
          {/* Short tasks are sheets on iOS: compose at 60% (full with the keyboard), the passport full height. */}
          <Stack.Screen name="announce" options={composeOptions(Platform.OS)} />
          <Stack.Screen name="announcement/[id]" options={{ title: 'Announcement' }} />
          <Stack.Screen name="expense-new" options={{ presentation: 'modal', title: 'New expense' }} />
          <Stack.Screen name="passport/[id]" options={passportOptions(Platform.OS)} />
          <Stack.Screen name="notification/[id]" options={{ title: 'Notification' }} />
          <Stack.Screen name="office-message/index" options={{ title: 'From the office' }} />
          <Stack.Screen name="office-message/[id]" options={{ title: 'From the office' }} />
          <Stack.Screen name="licences" options={{ title: 'Licences' }} />
        </Stack.Protected>
        {/* The pages for developers, signed in or not: dev builds and EXPO_PUBLIC_SPECIMEN=1 only. */}
        <Stack.Protected guard={SPECIMEN}>
          <Stack.Screen name="dev/specimen" options={{ title: 'Specimen' }} />
          <Stack.Screen name="dev/coaches" options={{ title: 'Coaches' }} />
        </Stack.Protected>
      </Stack>
    </StaffData>
  );
}

/** A query error (FORBIDDEN after deactivation, say) shows a recover / sign-out screen. */
function GuardedShell() {
  const { revoke, signOut } = useStaffSession();
  return (
    <AppErrorBoundary onRevoked={revoke} onSignOut={signOut}>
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
  // Native builds carry their faces from the first frame; only the web preview loads them.
  const fontsReady = useAppFonts();
  const theme = useSchemeTheme(staffThemes);
  // The window behind every screen takes the scheme's ground, so a transition, a sheet or the
  // keyboard never flashes white in the dark (or night in the light). Only once the splash has
  // gone: on iOS the call waits for the main thread, which is busy drawing the first screen, and
  // Expo runs every module's async calls one at a time, so during the launch it held the saved
  // session's read (and every other one) for about 400 ms. Until then the splash covers the
  // window: on iOS it already has the last launch's ground (expo-system-ui restores it at
  // start-up); on Android it has the theme's own background (saved there, but not restored).
  const launchGone = useLaunchGone();
  useEffect(() => {
    if (!launchGone) return;
    SystemUI.setBackgroundColorAsync(theme.color.paper).catch(() => undefined);
  }, [launchGone, theme.color.paper]);
  if (!fontsReady) {
    return null;
  }
  if (!clients) {
    return (
      <ThemeProvider theme={theme}>
        <MissingConfiguration />
      </ThemeProvider>
    );
  }
  return (
    <ThemeProvider theme={theme}>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      {/* The keyboard's real position, frame by frame, for every form (sign-in, expenses, headcount). */}
      <KeyboardProvider>
        <ConvexAuth clients={clients}>
          <AppStoreProvider fallback={<Waiting />}>
            <StaffSessionProvider>
              <GuardedShell />
            </StaffSessionProvider>
          </AppStoreProvider>
        </ConvexAuth>
      </KeyboardProvider>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  launch: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  launchMark: { height: 160, width: 160 },
  launchSpinner: { left: 0, position: 'absolute', right: 0, top: '50%', transform: [{ translateY: 112 }] },
});

export default ObserveRoot.wrap(RootLayout);
