import { customerDarkTheme, customerTheme } from '@citius/ui';
import { act, render, screen, within } from '@testing-library/react-native';
import { Appearance, AppState, type AppStateStatus, StyleSheet, TurboModuleRegistry } from 'react-native';

import RootLayout from './app/_layout';

/**
 * The phone switching between light and dark while the app runs: the whole app follows, in both
 * directions, however it hears of the switch (React Native's appearance event, the app coming
 * back to the foreground, or a configuration change reported to expo-localization).
 */

/** The phone's own setting, as the native Appearance module reads it. */
let mockPhone: 'light' | 'dark' = 'light';
const mockStatusBar: string[] = [];
const mockLocales = {
  listeners: new Set<() => void>(),
  value: [{ languageCode: 'en', languageTag: 'en-IN' }],
  /** A configuration change, as expo-localization reports it: a fresh list, the same locales. */
  changed() {
    this.value = [...this.value];
    this.listeners.forEach((listener) => listener());
  },
};

jest.mock('expo-localization', () => ({
  getLocales: () => mockLocales.value,
  useLocales: () => {
    const { useSyncExternalStore } = jest.requireActual('react');
    return useSyncExternalStore(
      (listener: () => void) => {
        mockLocales.listeners.add(listener);
        return () => mockLocales.listeners.delete(listener);
      },
      () => mockLocales.value
    );
  },
}));
jest.mock('expo-observe', () => ({ Observe: { configure: jest.fn() }, ObserveRoot: { wrap: (root: unknown) => root } }));
jest.mock('expo-splash-screen', () => ({
  hideAsync: jest.fn(async () => undefined),
  preventAutoHideAsync: jest.fn(async () => undefined),
  setOptions: jest.fn(),
}));
jest.mock('expo-system-ui', () => ({ setBackgroundColorAsync: jest.fn(async () => undefined) }));
const SystemUI = jest.requireMock<{ setBackgroundColorAsync: jest.Mock }>('expo-system-ui');
/** Whether the launch screen has left (`useLaunchShown`). */
let mockShown = true;
jest.mock('@/components/journeys/fingers-heard', () => {
  const { View } = jest.requireActual('react-native');
  return { FingersHeard: ({ children }: { children: React.ReactNode }) => <View testID="fingers-heard">{children}</View> };
});
jest.mock('expo-status-bar', () => ({
  StatusBar: ({ style }: { style: string }) => {
    mockStatusBar.push(style);
    return null;
  },
}));
// The phone's notifications, which the checklist sets up as the root loads.
jest.mock('expo-notifications', () => ({ setNotificationHandler: () => undefined }));
// Without a backend the root shows its configuration screen: the providers and theme are the real ones.
jest.mock('@/lib/clients', () => ({ clients: null }));
jest.mock('@/lib/env', () => ({ publicConfig: { missing: ['EXPO_PUBLIC_CONVEX_URL'], ok: false }, WEBSITE_URL: 'https://example.com' }));
jest.mock('@/lib/app-store-boot', () => ({ startAppStore: () => Promise.resolve({}) }));
jest.mock('@/lib/stored-session', () => ({ readStoredSessionAtBoot: () => Promise.resolve(false) }));
jest.mock('@/lib/app-store', () => ({
  AppStoreProvider: ({ children }: { children: unknown }) => children,
  useStoredValue: (_key: string, initial: unknown) => [initial, jest.fn(), true],
}));
jest.mock('@/components/launch-curtain', () => ({
  LaunchCurtain: ({ children }: { children: unknown }) => children,
  useLaunchDone: () => () => undefined,
  useLaunchPainted: () => () => undefined,
  useLaunchShown: () => mockShown,
}));
jest.mock('@citius/core/perf', () => ({ perfMark: jest.fn() }));

const appearanceListeners = new Set<(preferences: { colorScheme: 'light' | 'dark' }) => void>();
const appStateListeners = new Set<(state: AppStateStatus) => void>();

beforeEach(() => {
  mockPhone = 'light';
  mockShown = true;
  SystemUI.setBackgroundColorAsync.mockClear();
  jest.spyOn(TurboModuleRegistry, 'get').mockImplementation(((name: string) =>
    name === 'Appearance' ? { getColorScheme: () => mockPhone } : null) as typeof TurboModuleRegistry.get);
  jest.spyOn(Appearance, 'addChangeListener').mockImplementation((listener) => {
    appearanceListeners.add(listener);
    return { remove: () => appearanceListeners.delete(listener) } as never;
  });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appStateListeners.add(listener);
    return { remove: () => appStateListeners.delete(listener) } as never;
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

/** The colour behind the configuration screen: the theme's ground. */
function ground() {
  let node = screen.getByText('Citius is not configured').parent;
  while (node && !StyleSheet.flatten(node.props.style)?.backgroundColor) node = node.parent;
  return StyleSheet.flatten(node?.props.style)?.backgroundColor;
}

function expectScheme(scheme: 'light' | 'dark') {
  expect(ground()).toBe((scheme === 'dark' ? customerDarkTheme : customerTheme).color.paper);
  // Light status icons on the dark ground, dark ones on the light.
  expect(mockStatusBar.at(-1)).toBe(scheme === 'dark' ? 'light' : 'dark');
}

async function renderRoot() {
  await render(<RootLayout />);
  await act(async () => undefined);
}

it('follows the phone both ways when React Native reports the switch', async () => {
  await renderRoot();
  expectScheme('light');
  mockPhone = 'dark';
  await act(async () => appearanceListeners.forEach((listener) => listener({ colorScheme: 'dark' })));
  expectScheme('dark');
  mockPhone = 'light';
  await act(async () => appearanceListeners.forEach((listener) => listener({ colorScheme: 'light' })));
  expectScheme('light');
});

it('asks the phone again on coming back to the foreground, when no switch was reported', async () => {
  await renderRoot();
  expectScheme('light');
  mockPhone = 'dark';
  await act(async () => appStateListeners.forEach((listener) => listener('background')));
  expectScheme('light');
  await act(async () => appStateListeners.forEach((listener) => listener('active')));
  expectScheme('dark');
  mockPhone = 'light';
  await act(async () => appStateListeners.forEach((listener) => listener('active')));
  expectScheme('light');
});

it('asks the phone again on any configuration change, with the app open', async () => {
  await renderRoot();
  expectScheme('light');
  mockPhone = 'dark';
  await act(async () => mockLocales.changed());
  expectScheme('dark');
  mockPhone = 'light';
  await act(async () => mockLocales.changed());
  expectScheme('light');
});

it('gives the window the scheme’s ground only once the launch screen has left, then follows the phone', async () => {
  mockShown = false;
  const { rerender } = await render(<RootLayout />);
  await act(async () => undefined);
  // On iOS the call waits for the main thread, and holds every other native call while it does.
  expect(SystemUI.setBackgroundColorAsync).not.toHaveBeenCalled();
  mockShown = true;
  await rerender(<RootLayout />);
  expect(SystemUI.setBackgroundColorAsync).toHaveBeenLastCalledWith(customerTheme.color.paper);
  mockPhone = 'dark';
  await act(async () => appearanceListeners.forEach((listener) => listener({ colorScheme: 'dark' })));
  expect(SystemUI.setBackgroundColorAsync).toHaveBeenLastCalledWith(customerDarkTheme.color.paper);
});

it('has every finger in the app heard, the ones on the tab bar too (`FingersHeard`)', async () => {
  await renderRoot();
  expect(within(screen.getByTestId('fingers-heard')).getByText('Citius is not configured')).toBeOnTheScreen();
});
