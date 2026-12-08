import { ConvexAuthProvider } from '@citius/core/convex-auth';
import { perfMark } from '@citius/core/perf';
import { Observe, ObserveRoot } from 'expo-observe';
import {
  DelayedSpinner,
  face,
  stackMotion,
  staffThemes,
  Text,
  ThemeProvider,
  useAppFonts,
  useAppTheme,
  useSchemeTheme,
} from '@citius/ui';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useEffect } from 'react';
import { LogBox, Platform, View } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { useReducedMotion } from 'react-native-reanimated';

import { AppErrorBoundary } from '@/components/error-boundary';
import { OutboxProvider } from '@/features/expenses/outbox-context';
import { FieldSyncProvider } from '@/features/field-sync/field-sync-context';
import { StaffSessionProvider, useStaffSession } from '@/features/gate/session';
import { StillConnecting } from '@/features/gate/still-connecting';
import { TripsProvider } from '@/features/trips/trips-context';
import { AppStoreProvider } from '@/lib/app-store';
import { clients } from '@/lib/clients';
import { useOnline } from '@/lib/network';
import { publicConfig } from '@/lib/env';
import { composeOptions, passportOptions } from '@/lib/sheet-options';
import { SPECIMEN } from '@/lib/specimen';
import { ToastProvider } from '@/lib/toast';

// A known React Native dev-only warning from native scroll animations; it has no effect in release.
LogBox.ignoreLogs(['Sending `onAnimatedValueUpdate` with no listeners registered']);

void SplashScreen.preventAutoHideAsync();
perfMark('connect', 'root-module');

// Launch and navigation timings go to EAS Observe. Route params can carry traveller and trip ids,
// so they are stripped from exported navigation metrics.
Observe.configure({ integrations: { 'expo-router': { filteredParams: ['token', 'id', 'code'] } } });

function Waiting() {
  const theme = useAppTheme();
  return (
    <View
      accessibilityLabel="Loading Citius Connect"
      style={{ alignItems: 'center', backgroundColor: theme.color.ground, flex: 1, justifyContent: 'center' }}
    >
      <DelayedSpinner color={theme.color.primary} />
    </View>
  );
}

function MissingConfiguration() {
  const theme = useAppTheme();
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);
  return (
    <View style={{ backgroundColor: theme.color.ground, flex: 1, gap: 12, justifyContent: 'center', padding: 24 }}>
      <Text accessibilityRole="header" variant="title">
        Citius Connect is not configured
      </Text>
      <Text>
        This build has no backend address. Set {publicConfig.ok ? '' : publicConfig.missing.join(' and ')} in .env.local and
        restart the bundler.
      </Text>
    </View>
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
    if (gate.kind !== 'loading') {
      perfMark('connect', 'gate-resolved');
      void SplashScreen.hideAsync();
    }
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
          contentStyle: { backgroundColor: theme.color.ground },
          headerBackButtonDisplayMode: 'minimal',
          headerShadowVisible: false,
          headerStyle: { backgroundColor: theme.color.ground },
          headerTintColor: theme.color.ink,
          headerTitleStyle: { ...face(theme, 'semibold'), fontSize: 17 },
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
          <Stack.Screen name="licences" options={{ title: 'Licences' }} />
        </Stack.Protected>
        {/* The design-system specimen, signed in or not: dev builds and EXPO_PUBLIC_SPECIMEN=1 only. */}
        <Stack.Protected guard={SPECIMEN}>
          <Stack.Screen name="dev/specimen" options={{ title: 'Specimen' }} />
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
  // keyboard never flashes white in the dark (or night in the light).
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.color.ground).catch(() => undefined);
  }, [theme.color.ground]);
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

export default ObserveRoot.wrap(RootLayout);
