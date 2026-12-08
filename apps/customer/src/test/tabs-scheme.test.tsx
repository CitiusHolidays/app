import { type AppTheme, customerDarkTheme, customerTheme } from '@citius/ui';
import { Stack } from 'expo-router';
import { act, renderRouter } from 'expo-router/testing-library';
import { useSyncExternalStore } from 'react';
import { Platform, Text } from 'react-native';

import CustomerTabs from '@/app/(tabs)/_layout';
import { themed } from '@/test/render';

// The props the layout hands the native tabs, last render first.
const mockTabProps: Record<string, unknown>[] = [];

// The router's test helpers swap in Reanimated's own mock, which throws under this suite's Jest
// (jest.setup.ts); keep the suite's stand-in, and their linking stub.
jest.mock('expo-router/build/testing-library/mocks', () => ({}));
jest.mock('expo-linking', () => ({
  ...jest.requireActual('expo-linking'),
  addEventListener: () => ({ remove: () => undefined }),
  createURL: (path: string) => `citius://${path}`,
  resolveScheme: () => 'citius',
}));
// Native tabs need the native view; a plain slot that records its props stands in.
jest.mock('expo-router/native-tabs', () => {
  const { Slot } = jest.requireActual('expo-router');
  const Part = () => null;
  const Trigger = Object.assign(() => null, { Icon: Part, Label: Part });
  const Tabs = ({ children: _children, ...props }: Record<string, unknown>) => {
    mockTabProps.unshift(props);
    return <Slot />;
  };
  return { NativeTabs: Object.assign(Tabs, { BottomAccessory: Part, Trigger }) };
});
jest.mock('@/features/session/session', () => ({
  PENDING_INVITE_KEY: 'session:pendingInvite',
  useCustomerSession: () => ({ gate: { kind: 'signedIn', offline: false } }),
}));
jest.mock('@/lib/app-store', () => ({ useStoredValue: (_key: string, initial: unknown) => [initial, jest.fn(async () => undefined), true] }));
jest.mock('@/i18n/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/specimens/use-seeded-data', () => ({
  useJourneysData: () => ({ offline: false, pendingInvite: null, trips: { data: [], savedAt: null, status: 'live' } }),
  useTripData: () => ({ offline: false, summary: undefined, trip: { data: undefined, savedAt: null, status: 'loading' } }),
}));

// The phone's switch, from outside the router: the layout's theme provider re-renders with it.
let mockTheme: AppTheme = customerTheme;
const themeListeners = new Set<() => void>();
function flipTo(theme: AppTheme) {
  mockTheme = theme;
  for (const listener of themeListeners) listener();
}
function subscribe(listener: () => void) {
  themeListeners.add(listener);
  return () => {
    themeListeners.delete(listener);
  };
}
const currentTheme = () => mockTheme;

function SwitchableTabs() {
  const theme = useSyncExternalStore(subscribe, currentTheme, currentTheme);
  return themed(<CustomerTabs />, theme);
}

const routes = {
  '(tabs)/_layout': SwitchableTabs,
  '(tabs)/index': () => <Text>Journeys</Text>,
  _layout: () => <Stack />,
};

const latest = () => mockTabProps[0] ?? {};

describe('the tab bar and the light/dark switch', () => {
  const os = Platform.OS;
  beforeEach(() => {
    mockTabProps.length = 0;
    mockTheme = customerTheme;
  });
  afterEach(() => {
    Platform.OS = os;
  });

  it('on Android, tells the native bar the scheme, and the new one when the phone switches', async () => {
    Platform.OS = 'android';
    await renderRouter(routes, { initialUrl: '/' });
    expect(latest().unstable_nativeProps).toEqual({ colorScheme: 'light' });
    expect(latest().backgroundColor).toBe(customerTheme.color.card);

    await act(async () => flipTo(customerDarkTheme));
    expect(latest().unstable_nativeProps).toEqual({ colorScheme: 'dark' });
    expect(latest().backgroundColor).toBe(customerDarkTheme.color.card);

    await act(async () => flipTo(customerTheme));
    expect(latest().unstable_nativeProps).toEqual({ colorScheme: 'light' });
    expect(latest().backgroundColor).toBe(customerTheme.color.card);
  });

  it('on iOS, leaves the bar to follow the phone itself', async () => {
    Platform.OS = 'ios';
    await renderRouter(routes, { initialUrl: '/' });
    expect(latest().unstable_nativeProps).toBeUndefined();
    expect(latest().backgroundColor).toBeUndefined();
  });
});
