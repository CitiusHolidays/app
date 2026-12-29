import { createMemoryStore, LiveStore } from '@citius/data';
import { act, render, screen } from '@testing-library/react-native';

import RootLayout from './app/_layout';
import { remindersKey } from './features/checklist/reminders';
import { newTick, tickKey } from './features/checklist/ticks';
import { consentRowKey, type OpenConsent } from './features/trips/consent-row';
import { AppConnection, ConsentLine } from './features/trips/consent-server-for-tests';

/** What the root mounts beside the screens: the checklist's work and the consent choices, away from them. */

const mockApp: { live: LiveStore } = { live: new LiveStore(createMemoryStore()) };
const mockServer = { mutation: jest.fn(), query: jest.fn() };
const mockSession = { signedIn: true };
let mockLine = new ConsentLine();
let mockConnection = new AppConnection();
let mockTripRead: () => unknown = () => undefined;
const mockHeld = new Map<string, { content: object; identifier: string }>();

jest.mock('expo-observe', () => ({ Observe: { configure: jest.fn() }, ObserveRoot: { wrap: (root: unknown) => root } }));
jest.mock('expo-splash-screen', () => ({ hideAsync: jest.fn(async () => undefined), preventAutoHideAsync: jest.fn(async () => undefined), setOptions: jest.fn() }));
jest.mock('expo-system-ui', () => ({ setBackgroundColorAsync: jest.fn(async () => undefined) }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('expo-localization', () => {
  const locales = [{ languageCode: 'en', languageTag: 'en-IN' }];
  return { getLocales: () => locales, useLocales: () => locales };
});
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useRootNavigationState: () => ({ key: 'root' }) }));
jest.mock('expo-notifications', () => ({
  addNotificationResponseReceivedListener: () => ({ remove: () => undefined }),
  AndroidImportance: { DEFAULT: 3 },
  cancelScheduledNotificationAsync: async (id: string) => void mockHeld.delete(id),
  dismissNotificationAsync: async () => undefined,
  getAllScheduledNotificationsAsync: async () => [...mockHeld.values()],
  getLastNotificationResponse: () => null,
  getPresentedNotificationsAsync: async () => [],
  SchedulableTriggerInputTypes: { DATE: 'date' },
  scheduleNotificationAsync: async () => '',
  setNotificationHandler: () => undefined,
}));
jest.mock('convex/react', () => ({ useConvex: () => mockServer, useQuery: (_ref: unknown, args: unknown) => (args === 'skip' ? undefined : mockTripRead()) }));
jest.mock('@citius/core/convex-auth', () => ({ ConvexAuthProvider: ({ children }: { children: unknown }) => children }));
jest.mock('@citius/core/perf', () => ({ perfMark: jest.fn(), usePerfMark: jest.fn() }));
jest.mock('@citius/core', () => ({ createAppConvexClient: () => mockLine.connect() }));
jest.mock('@/lib/clients', () => ({
  clients: {
    auth: { $store: { atoms: { session: { get: () => ({ data: { session: { id: 's' }, user: { id: 'parent' } } }) } } }, convex: { token: async () => ({ data: { token: 'parent' } }) } },
    get convex() {
      return mockConnection;
    },
  },
}));
jest.mock('@/lib/env', () => ({ publicConfig: { convexUrl: 'https://choices.convex.cloud', missing: [], ok: true }, WEBSITE_URL: 'https://example.com' }));
jest.mock('@/lib/network', () => ({ useOnline: () => true }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/lib/stored-session', () => ({ readStoredSessionAtBoot: () => Promise.resolve(true) }));
jest.mock('@/lib/app-store-boot', () => ({ startAppStore: () => Promise.resolve({}) }));
jest.mock('@/lib/app-store', () => {
  const { useLiveValue } = jest.requireActual('@citius/data');
  return {
    AppStoreProvider: ({ children }: { children: unknown }) => children,
    useAppStore: () => mockApp,
    useStoredValue: (key: string | null, initial: unknown) => useLiveValue(mockApp.live, key, initial),
  };
});
jest.mock('@/components/launch-curtain', () => ({ LaunchCurtain: ({ children }: { children: unknown }) => children, useLaunchDone: () => () => undefined, useLaunchShown: () => true }));
jest.mock('@/features/session/session', () => ({
  CustomerSessionProvider: ({ children }: { children: unknown }) => children,
  useCustomerSession: () => ({ gate: { kind: mockSession.signedIn ? 'signedIn' : 'signedOut' }, live: mockSession.signedIn, offline: false, signOut: async () => undefined }),
}));
// The screens stand in for Journeys: signed out, there are none.
jest.mock('@/components/app-shell', () => {
  const { Text } = jest.requireActual('react-native');
  return { AppShell: () => (mockSession.signedIn ? <Text>Journeys</Text> : null), Waiting: () => null };
});

const TICK = { itemId: 'pack', travellerId: 'me', tripId: 't1' };

async function open(saved: Record<string, unknown> = {}) {
  const disk = createMemoryStore();
  for (const [key, value] of Object.entries(saved)) await disk.setJSON(key, value);
  mockApp.live = new LiveStore(disk);
  await render(<RootLayout />);
  await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));
}

beforeEach(() => {
  mockSession.signedIn = true;
  mockLine = new ConsentLine();
  mockConnection = new AppConnection();
  mockTripRead = () => undefined;
  mockHeld.clear();
  mockServer.mutation.mockReset().mockResolvedValue({ state: 'done', updatedAt: 1 });
  mockServer.query.mockReset().mockResolvedValue(null);
});

it('sends a waiting tick from any screen, once', async () => {
  await open({ [tickKey(TICK)]: newTick('t1', { id: 'pack', state: 'todo', travellerId: 'me' } as never, true, Date.now()) });
  expect(screen.getByText('Journeys')).toBeOnTheScreen();
  expect(mockServer.mutation).toHaveBeenCalledTimes(1);
  expect(mockServer.mutation.mock.calls[0]?.[1]).toEqual({ ...TICK, done: true });
});

it('sends a tick that still waits out its pause the moment the app’s own connection is back, once', async () => {
  const tick = { ...newTick('t1', { id: 'pack', state: 'todo', travellerId: 'me' } as never, true, Date.now()), attempts: 4, nextAttemptAt: Date.now() + 240_000 };
  await open({ [tickKey(TICK)]: tick });
  // The start of the app counts as the line coming back.
  mockServer.mutation.mockClear();
  await act(async () => void mockApp.live.set(tickKey(TICK), tick));
  await act(async () => mockConnection.tell());
  expect(mockServer.mutation).not.toHaveBeenCalled();
  await act(async () => mockConnection.comeBack());
  expect(mockServer.mutation).toHaveBeenCalledTimes(1);
  expect(mockServer.mutation.mock.calls[0]?.[1]).toEqual({ ...TICK, done: true });
});

it('closes a consent choice left open, from any screen, once', async () => {
  const choice: OpenConsent = { action: 'withdrawn', attempts: 0, by: 'parent', held: null, kind: 'open', minorTravellerId: 'ravi', nextAttemptAt: 0, refused: null, requestId: 'request-0000000001', seenTurn: 1, tripId: 't1' };
  await open({ [consentRowKey('t1', 'ravi')]: choice });
  expect(screen.getByText('Journeys')).toBeOnTheScreen();
  expect(mockLine.flights.map(({ args, name }) => [name, args])).toEqual([
    ['closeParentalConsentChoice', { minorTravellerId: 'ravi', requestId: 'request-0000000001', seenTurn: 1, tripId: 't1' }],
  ]);
  await act(async () => mockLine.flights[0]!.resolve({ consent: 'withdrawn', consentTurn: 2, outcome: 'counted' }));
  expect(mockApp.live.snapshot(consentRowKey('t1', 'ravi'))?.value).toMatchObject({ held: { consent: 'withdrawn', consentTurn: 2 }, kind: 'settled' });
});

it('takes the reminders off the phone when nobody is signed in', async () => {
  mockSession.signedIn = false;
  const { PLANNED_PREFIX } = jest.requireActual<typeof import('./features/checklist/reminders')>('./features/checklist/reminders');
  mockHeld.set(`${PLANNED_PREFIX}t1`, { content: { body: '', data: { at: Date.now() + 1000, tripId: 't1' }, title: '' }, identifier: `${PLANNED_PREFIX}t1` });
  await open();
  expect([...mockHeld.keys()]).toEqual([]);
});

it('leaves Journeys drawn when a trip kept fresh for its reminders cannot be read', async () => {
  const quiet = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    const read = jest.fn(() => {
      throw new Error('[CONVEX Q(customerApp:getMyTrip)] Server Error');
    });
    mockTripRead = read;
    await open({ [remindersKey('t1')]: true });
    expect(read).toHaveBeenCalled();
    expect(screen.getByText('Journeys')).toBeOnTheScreen();
  } finally {
    quiet.mockRestore();
  }
});
