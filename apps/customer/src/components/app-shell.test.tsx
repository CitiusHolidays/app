import { Redirect, router, Slot, useLocalSearchParams } from 'expo-router';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { useSyncExternalStore } from 'react';
import { Text } from 'react-native';

import NotFound from '@/app/+not-found';
import SignIn from '@/app/sign-in';
import type { Gate } from '@/features/session/gate';
import * as flight from '@/components/journeys/flight';
import { darkTheme, themed } from '@/test/render';

import { AppShell } from './app-shell';

const INVITE = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123-_6';

/** The session the screens read; a test moves it along as the real provider would. */
const mockSession = {
  listeners: new Set<() => void>(),
  value: { gate: { kind: 'signedOut' } as Gate, signingOut: false },
  set(next: { gate: Gate; signingOut?: boolean }) {
    this.value = { signingOut: false, ...next };
    this.listeners.forEach((listener) => listener());
  },
  subscribe(listener: () => void) {
    mockSession.listeners.add(listener);
    return () => mockSession.listeners.delete(listener);
  },
};
const mockStored: Record<string, unknown> = {};

// The router's test helpers swap in Reanimated's own mock, which throws under this suite's Jest
// (jest.setup.ts); keep the suite's stand-in, and their linking stub.
jest.mock('expo-router/build/testing-library/mocks', () => ({}));
// The layer over the app has its own tests.
jest.mock('@/components/journeys/flight-overlay', () => ({ FlightOverlay: () => null }));
jest.mock('expo-linking', () => ({
  ...jest.requireActual('expo-linking'),
  addEventListener: () => ({ remove: () => undefined }),
  createURL: (path: string) => `citius://${path}`,
  resolveScheme: () => 'citius',
}));
jest.mock('@/features/session/session', () => ({
  PENDING_INVITE_KEY: 'session:pendingInvite',
  RETURN_TO_KEY: 'session:returnTo',
  SERVER_STALL_MS: 8000,
  useCustomerSession: () => {
    const { useSyncExternalStore: useStore } = jest.requireActual('react');
    return useStore(mockSession.subscribe, () => mockSession.value);
  },
}));
jest.mock('@/lib/app-store', () => ({
  useStoredValue: (key: string, initial: unknown) => [mockStored[key] ?? initial, jest.fn(async () => undefined), true],
}));
jest.mock('@/features/auth/methods', () => ({
  isEmail: () => true,
  requestEmailLink: jest.fn(),
  SIGN_IN_METHODS: [{ available: true, id: 'email' }],
  verifyEmailLink: jest.fn(async () => ({ ok: true })),
}));
jest.mock('@citius/core/perf', () => ({ perfMark: jest.fn(), usePerfMark: jest.fn() }));
const mockLaunch = { shown: true };
jest.mock('@/components/launch-curtain', () => ({ useLaunchDone: () => () => undefined, useLaunchShown: () => mockLaunch.shown }));
jest.mock('@/components/sign-in-hero', () => ({ SignInHero: () => null }));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/i18n/i18n', () => {
  const { en } = jest.requireActual('@/i18n/locales/en');
  const t = (key: string, vars: Record<string, string> = {}) =>
    (en[key] as string).replace(/\{(\w+)\}/g, (_match: string, name: string) => vars[name] ?? '');
  return { useI18n: () => ({ t }) };
});

type JsonNode = { children?: JsonNode[] | null; props?: Record<string, unknown>; type?: string } | string | null;

/** One prop of every native view of a type on show, in order. */
function nativeProp(type: string, prop: string) {
  const found: unknown[] = [];
  const walk = (node: JsonNode | JsonNode[]) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node === 'string') return;
    if (node.type === type) found.push(node.props?.[prop]);
    node.children?.forEach(walk);
  };
  walk(screen.toJSON() as JsonNode | JsonNode[]);
  return found;
}

/** The stack animation of each native screen on show (react-native-screens' `stackAnimation`). */
const screenAnimations = () => nativeProp('RNSScreen', 'stackAnimation');

function useGate() {
  return useSyncExternalStore(mockSession.subscribe, () => mockSession.value.gate);
}

/** Stand-ins for the screens around sign-in; the tabs redirect to sign-in as the real ones do. */
const routes = {
  '(tabs)/_layout': function Tabs() {
    return useGate().kind === 'signedIn' ? <Slot /> : <Redirect href="/sign-in" />;
  },
  '(tabs)/index': () => <Text>Journeys</Text>,
  _layout: () => themed(<AppShell />),
  'delete-account': () => null,
  invite: function Invite() {
    const { token } = useLocalSearchParams<{ token: string }>();
    return <Text>{`invite ${token}`}</Text>;
  },
  '+not-found': NotFound,
  'invite-entry': () => null,
  language: () => null,
  'sign-in': SignIn,
  'trip/[id]/index': () => null,
  'trip/[id]/plan': () => null,
  'trip/[id]/updates': () => null,
};

const loadingScreen = () => screen.queryByLabelText('Citius');

describe('app shell', () => {
  beforeEach(() => {
    mockSession.set({ gate: { kind: 'signedOut' } });
    mockLaunch.shown = true;
    for (const key of Object.keys(mockStored)) delete mockStored[key];
  });

  it('shows the loading screen on a cold start, until the gate settles', async () => {
    mockSession.set({ gate: { kind: 'loading' } });
    await renderRouter(routes, { initialUrl: '/' });
    expect(loadingScreen()).toBeOnTheScreen();
    await act(async () => mockSession.set({ gate: { kind: 'signedOut' } }));
    expect(loadingScreen()).toBeNull();
    expect(screen.getByRole('button', { name: 'Email me a link' })).toBeOnTheScreen();
  });

  it('hears iOS give the tabs their touches again as a trip closes over them, and nothing before', async () => {
    const takes = jest.spyOn(flight, 'journeysTakes');
    mockSession.set({ gate: { kind: 'signedIn', offline: false } as Gate });
    await renderRouter(routes, { initialUrl: '/' });
    const tabs = (name: string) => nativeProp('RNSScreen', name)[0] as (event: object) => void;
    await act(async () => router.push('/trip/kashmir'));
    for (const name of ['onWillDisappear', 'onDisappear']) await act(async () => tabs(name)({ nativeEvent: {} }));
    await act(async () => router.back());
    await act(async () => tabs('onWillAppear')({ nativeEvent: {} }));
    expect(takes).not.toHaveBeenCalled();
    await act(async () => tabs('onAppear')({ nativeEvent: {} }));
    expect(takes).toHaveBeenCalledTimes(1);
    takes.mockRestore();
  });

  it('keeps sign-in on screen while an email link signs in, then opens the invite that was waiting', async () => {
    mockStored['session:pendingInvite'] = INVITE;
    const rendered = await renderRouter(routes, { initialUrl: '/' });
    expect(rendered.getPathname()).toBe('/sign-in');

    // The email link arrives and is verified; Convex has not taken the new session yet.
    await act(async () => router.navigate({ params: { token: 'link-token' }, pathname: '/sign-in' }));
    await act(async () => mockSession.set({ gate: { kind: 'loading' } }));
    expect(loadingScreen()).toBeNull();
    expect(screen.getByText('Signing you in…')).toBeOnTheScreen();

    await act(async () => mockSession.set({ gate: { kind: 'signedIn', offline: false } }));
    expect(rendered.getPathname()).toBe('/invite');
    expect(screen.getByText(`invite ${INVITE}`)).toBeOnTheScreen();
    expect(screen.queryByText('Journeys')).toBeNull();
  });

  it('opens sign-in with no slide while the launch screen covers a cold start (S7, F14)', async () => {
    mockLaunch.shown = false;
    const launch = await renderRouter(routes, { initialUrl: '/' });
    expect(launch.getPathname()).toBe('/sign-in');
    expect(screenAnimations()).toEqual(['none']);
  });

  it('opens sign-in with the stack push once the launch is over (signed out later)', async () => {
    const later = await renderRouter(routes, { initialUrl: '/' });
    expect(later.getPathname()).toBe('/sign-in');
    expect(screenAnimations()).toEqual(['default']);
  });

  // The router's own theme is always light here: unset, iOS drew the back button at night as a grey
  // disc with a black arrow.
  it.each([
    ['dark', darkTheme],
    ['light', undefined],
  ] as const)("draws the header's own controls, the back button too, for %s mode", async (scheme, theme) => {
    mockSession.set({ gate: { kind: 'signedIn', offline: false } });
    await renderRouter({ ...routes, _layout: () => themed(<AppShell />, theme) }, { initialUrl: '/language' });
    const styles = nativeProp('RNSScreenStackHeaderConfig', 'experimental_userInterfaceStyle');
    expect(styles.length).toBeGreaterThan(0);
    expect(new Set(styles)).toEqual(new Set([scheme]));
  });

  it('opens Journeys for a page there is none of, signed in, and sign-in when not, with no word for developers', async () => {
    mockSession.set({ gate: { kind: 'signedIn', offline: false } });
    const signedIn = await renderRouter(routes, { initialUrl: '/no/such/page' });
    expect(screen.getByText('Journeys')).toBeOnTheScreen();
    expect(screen.queryByText(/Unmatched|Sitemap|could not be found/i)).toBeNull();
    await signedIn.unmount();
    mockSession.set({ gate: { kind: 'signedOut' } });
    await renderRouter(routes, { initialUrl: '/no/such/page' });
    expect(screen.getByRole('button', { name: 'Email me a link' })).toBeOnTheScreen();
  });

  it('builds no list of its pages into the app', () => {
    const { plugins } = jest.requireActual('../../app.json').expo as { plugins: unknown[] };
    expect(plugins).toContainEqual(['expo-router', { sitemap: false }]);
  });

  it('covers signing out with the loading screen', async () => {
    mockSession.set({ gate: { kind: 'signedIn', offline: false } });
    await renderRouter(routes, { initialUrl: '/' });
    expect(screen.getByText('Journeys')).toBeOnTheScreen();
    await act(async () => mockSession.set({ gate: { kind: 'loading' }, signingOut: true }));
    expect(loadingScreen()).toBeOnTheScreen();
    expect(screen.queryByText('Journeys')).toBeNull();
  });
});
