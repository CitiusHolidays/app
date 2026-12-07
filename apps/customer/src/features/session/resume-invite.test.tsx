import { router, Stack, useLocalSearchParams } from 'expo-router';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import CustomerTabs from '@/app/(tabs)/_layout';
import { themed } from '@/test/render';

const INVITE = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123-_6';
const mockStored: Record<string, unknown> = {};

// The router's test helpers swap in Reanimated's own mock, which throws under this suite's Jest
// (jest.setup.ts); keep the suite's stand-in, and their linking stub.
jest.mock('expo-router/build/testing-library/mocks', () => ({}));
jest.mock('expo-linking', () => ({
  ...jest.requireActual('expo-linking'),
  addEventListener: () => ({ remove: () => undefined }),
  createURL: (path: string) => `citius://${path}`,
  resolveScheme: () => 'citius',
}));
// Native tabs need the native view; a plain slot keeps the layout's own logic under test.
jest.mock('expo-router/native-tabs', () => {
  const { Slot } = jest.requireActual('expo-router');
  const Part = () => null;
  const Trigger = Object.assign(() => null, { Icon: Part, Label: Part });
  return { NativeTabs: Object.assign(() => <Slot />, { Trigger }) };
});
jest.mock('@/features/session/session', () => ({
  PENDING_INVITE_KEY: 'session:pendingInvite',
  useCustomerSession: () => ({ gate: { kind: 'signedIn', offline: false } }),
}));
jest.mock('@/lib/app-store', () => ({
  // The invite screen below does not clear the key, as a failed write would leave it.
  useStoredValue: (key: string, initial: unknown) => [mockStored[key] ?? initial, jest.fn(async () => undefined), true],
}));
jest.mock('@/i18n/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
// The tab accessory's trip: none here, so the layout's invite logic is all that runs.
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/specimens/use-seeded-data', () => ({
  useJourneysData: () => ({ offline: false, pendingInvite: null, trips: { data: [], savedAt: null, status: 'live' } }),
  useTripData: () => ({ offline: false, summary: undefined, trip: { data: undefined, savedAt: null, status: 'loading' } }),
}));
jest.mock('@/specimens/use-specimen', () => ({ useVariants: () => jest.requireActual('@/specimens/variants').RECOMMENDED }));

const routes = {
  '(tabs)/_layout': () => themed(<CustomerTabs />),
  '(tabs)/index': () => <Text>Journeys</Text>,
  _layout: () => <Stack />,
  invite: function Invite() {
    const { token } = useLocalSearchParams<{ token: string }>();
    return <Text>{`invite ${token}`}</Text>;
  },
  'sign-in': () => <Text>Sign in</Text>,
};

describe('Journeys with an invite still waiting', () => {
  beforeEach(() => {
    for (const key of Object.keys(mockStored)) delete mockStored[key];
  });

  it('opens the invite, once', async () => {
    mockStored['session:pendingInvite'] = INVITE;
    const rendered = await renderRouter(routes, { initialUrl: '/' });
    expect(rendered.getPathname()).toBe('/invite');
    expect(screen.getByText(`invite ${INVITE}`)).toBeOnTheScreen();

    // Back on Journeys, the same invite does not open again.
    await act(async () => router.back());
    expect(rendered.getPathname()).toBe('/');
    expect(screen.getByText('Journeys')).toBeOnTheScreen();
  });

  it('stays on Journeys when no invite is waiting', async () => {
    const rendered = await renderRouter(routes, { initialUrl: '/' });
    expect(rendered.getPathname()).toBe('/');
    expect(screen.getByText('Journeys')).toBeOnTheScreen();
  });
});
