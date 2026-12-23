import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import RootLayout, { ErrorBoundary } from '@/app/_layout';

import { FIRST_PAINT_LIMIT_MS, resetLaunchForTests, SPLASH_OUT_MS } from './launch';

jest.mock('expo-splash-screen', () => ({ hideAsync: jest.fn(async () => undefined), preventAutoHideAsync: jest.fn(async () => undefined), setOptions: jest.fn() }));
const SplashScreen = jest.requireMock<{ hideAsync: jest.Mock }>('expo-splash-screen');

jest.mock('expo-observe', () => ({ Observe: { configure: () => undefined }, ObserveRoot: { wrap: (root: unknown) => root } }));
jest.mock('expo-system-ui', () => ({ setBackgroundColorAsync: jest.fn(async () => undefined) }));
const SystemUI = jest.requireMock<{ setBackgroundColorAsync: jest.Mock }>('expo-system-ui');

// The app's first screen. Under Jest no screen draws its photo, so a signed-out launch only ever
// reveals through the time limit; `mockScreenThrows` makes the first screen fail as it renders.
let mockScreenThrows = false;
jest.mock('expo-router', () => {
  const Stack = ({ children }: { children: ReactNode }) => {
    if (mockScreenThrows) throw new Error('first screen failed');
    return children;
  };
  Stack.Screen = function Screen() {
    return null;
  };
  Stack.Protected = function Protected() {
    return null;
  };
  return { Stack };
});

const passThrough = ({ children }: { children: ReactNode }) => children;
let mockGate: { kind: string } = { kind: 'loading' };
jest.mock('@/lib/clients', () => ({ clients: { auth: {}, convex: {} } }));
jest.mock('@/lib/env', () => ({ publicConfig: { ok: true } }));
jest.mock('@citius/core/convex-auth', () => ({ ConvexAuthProvider: passThrough }));
jest.mock('@/lib/network', () => ({ useOnline: () => true }));
jest.mock('@/lib/app-store', () => ({ AppStoreProvider: passThrough }));
jest.mock('@/features/trips/trips-context', () => ({ TripsProvider: passThrough }));
jest.mock('@/features/expenses/outbox-context', () => ({ OutboxProvider: passThrough }));
jest.mock('@/features/field-sync/field-sync-context', () => ({ FieldSyncProvider: passThrough }));
jest.mock('@/lib/toast', () => ({ ToastProvider: passThrough }));
jest.mock('@/features/gate/session', () => ({
  StaffSessionProvider: passThrough,
  useStaffSession: () => ({ gate: mockGate, revoke: async () => undefined, signOut: async () => undefined }),
}));

const metrics = { frame: { height: 844, width: 390, x: 0, y: 0 }, insets: { bottom: 34, left: 0, right: 0, top: 47 } };
const launch = () =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <RootLayout />
    </SafeAreaProvider>
  );

describe('Connect cold start', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetLaunchForTests();
    SplashScreen.hideAsync.mockClear();
    SystemUI.setBackgroundColorAsync.mockClear();
    mockScreenThrows = false;
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('keeps the splash up while the session is worked out, then takes it away at once for a signed-in tour manager', async () => {
    mockGate = { kind: 'loading' };
    const { rerender } = await launch();
    await act(async () => jest.advanceTimersByTime(FIRST_PAINT_LIMIT_MS * 4));
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
    mockGate = { kind: 'staff' };
    await rerender(
      <SafeAreaProvider initialMetrics={metrics}>
        <RootLayout />
      </SafeAreaProvider>
    );
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  });

  it('signed out, waits for sign-in to be drawn but no longer than the limit when its photo never reports in', async () => {
    mockGate = { kind: 'signedOut' };
    await launch();
    await act(async () => jest.advanceTimersByTime(FIRST_PAINT_LIMIT_MS - 1));
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(1));
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  });

  it.each(['staff', 'signedOut'])('shows the error screen, out from under the splash, when the first screen fails as the app starts (%s)', async (kind) => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockGate = { kind };
    mockScreenThrows = true;
    await launch();
    expect(screen.getByText('Something went wrong')).toBeOnTheScreen();
    // Nothing that was going to take the splash away is still there: the error screen does.
    await act(async () => jest.advanceTimersByTime(FIRST_PAINT_LIMIT_MS * 4));
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  });

  it('sets the window’s ground only once the splash has gone, so the launch never waits on it', async () => {
    mockGate = { kind: 'loading' };
    const { rerender } = await launch();
    await act(async () => jest.advanceTimersByTime(FIRST_PAINT_LIMIT_MS * 4));
    expect(SystemUI.setBackgroundColorAsync).not.toHaveBeenCalled();
    mockGate = { kind: 'staff' };
    await rerender(
      <SafeAreaProvider initialMetrics={metrics}>
        <RootLayout />
      </SafeAreaProvider>
    );
    // The splash is fading out: still not yet.
    expect(SystemUI.setBackgroundColorAsync).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(SPLASH_OUT_MS));
    expect(SystemUI.setBackgroundColorAsync).toHaveBeenCalledTimes(1);
    expect(SystemUI.setBackgroundColorAsync).toHaveBeenCalledWith(expect.stringMatching(/^#/));
  });

  it('brings an error above the app’s own boundary out from under the splash too', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const retry = jest.fn(async () => undefined);
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ErrorBoundary error={new Error('provider failed')} retry={retry} />
      </SafeAreaProvider>
    );
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    // In the app's own words, with a way on; never the raw error.
    expect(screen.getByText('Something went wrong')).toBeOnTheScreen();
    expect(screen.queryByText(/provider failed/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
