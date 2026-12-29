import { type AppTheme, customerDarkTheme, customerTheme } from '@citius/ui';
import { router, Stack } from 'expo-router';
import { act, renderRouter, screen } from 'expo-router/testing-library';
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
  const Tabs = (props: Record<string, unknown>) => {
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
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const i18n = createI18n(jest.requireActual('@/i18n/languages').languageFor('en'));
  return { useI18n: () => i18n };
});
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
let mockTrips: { destination: string; phase: string; travelEndDate: string; travelStartDate: string; tripId: string }[] = [];
jest.mock('@/specimens/use-seeded-data', () => ({
  useJourneysData: () => ({ offline: false, pendingInvite: null, trips: { data: mockTrips, savedAt: null, status: 'live' } }),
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
    expect(latest().backgroundColor).toBe(customerTheme.color.bar);

    await act(async () => flipTo(customerDarkTheme));
    expect(latest().unstable_nativeProps).toEqual({ colorScheme: 'dark' });
    expect(latest().backgroundColor).toBe(customerDarkTheme.color.bar);

    await act(async () => flipTo(customerTheme));
    expect(latest().unstable_nativeProps).toEqual({ colorScheme: 'light' });
    expect(latest().backgroundColor).toBe(customerTheme.color.bar);
  });

  it('on iOS, leaves the bar to follow the phone itself', async () => {
    Platform.OS = 'ios';
    await renderRouter(routes, { initialUrl: '/' });
    expect(latest().unstable_nativeProps).toBeUndefined();
    expect(latest().backgroundColor).toBeUndefined();
  });
});

describe('the tabs under a trip', () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
  });

  it('on Android, are out of TalkBack’s way while a page lies over them, and back when it goes', async () => {
    Platform.OS = 'android';
    await renderRouter({ ...routes, _layout: () => <Stack screenOptions={{ presentation: 'transparentModal' }} />, 'trip/[id]/index': () => <Text>trip</Text> }, { initialUrl: '/' });
    const heard = () => screen.getByTestId('tabs', { includeHiddenElements: true }).props.importantForAccessibility;
    expect(heard()).toBe('auto');
    // The native bar hangs in the view that hides it from the start, not only once it hides.
    expect(screen.getByTestId('tabs').props.collapsable).toBe(false);
    await act(async () => router.push('/trip/kashmir'));
    expect(heard()).toBe('no-hide-descendants');
    await act(async () => router.back());
    expect(heard()).toBe('auto');
  });

  it('on Android, are hidden under a trip a link opened, and back when it closes', async () => {
    Platform.OS = 'android';
    await renderRouter({ ...routes, _layout: { default: () => <Stack screenOptions={{ presentation: 'transparentModal' }} />, unstable_settings: { initialRouteName: '(tabs)' } }, 'trip/[id]/index': () => <Text>trip</Text> }, { initialUrl: '/trip/kashmir' });
    const heard = () => screen.getByTestId('tabs', { includeHiddenElements: true }).props.importantForAccessibility;
    expect(heard()).toBe('no-hide-descendants');
    await act(async () => router.back());
    expect(heard()).toBe('auto');
  });

  it('on Android, are given back too after a close that was turned round before it was home', async () => {
    Platform.OS = 'android';
    await renderRouter({ ...routes, _layout: () => <Stack screenOptions={{ presentation: 'transparentModal' }} />, 'trip/[id]/index': () => <Text>trip</Text> }, { initialUrl: '/' });
    const heard = () => screen.getByTestId('tabs', { includeHiddenElements: true }).props.importantForAccessibility;
    await act(async () => router.push('/trip/kashmir'));
    // Closed and opened again in one go, then closed for good.
    await act(async () => {
      router.back();
      router.push('/trip/kashmir');
    });
    expect(heard()).toBe('no-hide-descendants');
    await act(async () => router.back());
    expect(heard()).toBe('auto');
  });
});

describe('the bar above the tabs', () => {
  const day = (offset: number) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  };
  const shown = async (start: number, end: number) => {
    mockTabProps.length = 0;
    mockTrips = [{ destination: 'Kashmir', travelEndDate: day(end), phase: 'upcoming', travelStartDate: day(start), tripId: 't1' }];
    await renderRouter(routes, { initialUrl: '/' });
    return Boolean((latest().children as unknown[])[0]);
  };
  afterEach(() => {
    mockTrips = [];
  });

  it('leaves "Today" out of its narrow line, where the stop needs the room, and says it aloud', async () => {
    await shown(-2, 5);
    const bar = (latest().children as { props: { children: { props: { inline: string; label: string } } } }[])[0]!.props.children.props;
    expect(bar.inline).toBe('Kashmir · Day\u00a03 of\u00a08');
    expect(bar.label).toBe('Kashmir, Today: Day\u00a03 of\u00a08. Open the trip');
  });

  it('is there while a trip is under way, and not for one three days off or over', async () => {
    expect(await shown(-2, 5)).toBe(true);
    expect(await shown(3, 10)).toBe(false);
    expect(await shown(-9, -2)).toBe(false);
  });
});

describe("a tab page's room at the top", () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
  });
  type Part = { props: { disableAutomaticContentInsets?: boolean; name?: string } };
  const pages = () => (latest().children as (Part | null)[]).filter((part): part is Part => Boolean(part?.props.name)).map(({ props }) => [props.name, props.disableAutomaticContentInsets]);

  it('on iOS, is the page\'s own on every tab: the tabs add no status bar of theirs to it', async () => {
    Platform.OS = 'ios';
    await renderRouter(routes, { initialUrl: '/' });
    expect(pages()).toEqual([['index', true], ['updates', true], ['me', true]]);
  });

  it('on Android, still leaves the tab bar its room', async () => {
    Platform.OS = 'android';
    await renderRouter(routes, { initialUrl: '/' });
    expect(pages()).toEqual([['index', false], ['updates', false], ['me', false]]);
  });
});

describe('a press on a tab', () => {
  it('is told to what is left of a trip coming home, with the tab it is on', async () => {
    const pressed = jest.spyOn(jest.requireActual<typeof import('@/components/journeys/flight')>('@/components/journeys/flight'), 'tabPressed');
    await renderRouter(routes, { initialUrl: '/' });
    const listeners = latest().screenListeners as (of: { route: { name: string } }) => { tabPress: () => void };
    listeners({ route: { name: 'me' } }).tabPress();
    expect(pressed.mock.calls).toEqual([['me']]);
    pressed.mockRestore();
  });
});
