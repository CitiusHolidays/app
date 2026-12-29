import { router, Stack, Tabs, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useCallback } from 'react';
import { Text } from 'react-native';

import Invite from '@/app/invite';
import { AddedMoment } from '@/components/invite-added';
import { clearFlight, flightMotion, flightStore, journeysBack, journeysLeft, layerKey, openThrough } from '@/components/journeys/flight';
import { closeScreen } from '@/lib/navigation';
import { picturesDrawn } from '@/test/flight';
import { themed } from '@/test/render';

import { useWayBack } from './use-trip-scroll';

/**
 * However a traveller comes back to Journeys, there is one Journeys with nothing under it, and the
 * next trip opened through its window goes home through it. On the real router, with the pages that
 * lead there by themselves; Journeys and the trip are stand-ins with the app's own way back.
 */

// As in `app-shell.test.tsx`: the router's own helpers would swap in Reanimated's mock, which throws here.
jest.mock('expo-router/build/testing-library/mocks', () => ({}));
jest.mock('expo-linking', () => ({
  ...jest.requireActual('expo-linking'),
  addEventListener: () => ({ remove: () => undefined }),
  createURL: (path: string) => `citius://${path}`,
  resolveScheme: () => 'citius',
}));
jest.mock('convex/react', () => ({ useMutation: () => jest.fn(), useQuery: () => undefined }));
jest.mock('@/features/session/session', () => ({
  PENDING_INVITE_KEY: 'session:pendingInvite',
  useCustomerSession: () => ({ gate: { kind: 'signedIn', offline: false }, live: true, offline: false, signOut: jest.fn() }),
}));
jest.mock('@/lib/app-store', () => ({ useStoredValue: (_key: string, initial: unknown) => [initial, jest.fn(async () => undefined), true] }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
jest.mock('@/i18n/i18n', () => {
  const i18n = jest.requireActual('@/i18n/create-i18n').createI18n(jest.requireActual('@/i18n/languages').languageFor('en'));
  return { useI18n: () => i18n };
});

let mounted = 0;
function Journeys() {
  useFocusEffect(
    useCallback(() => {
      journeysBack('ios');
      return journeysLeft;
    }, [])
  );
  return <Text ref={() => { mounted += 1; return () => { mounted -= 1; }; }}>journeys</Text>;
}
function Trip() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useWayBack(id);
  return <Text>{`trip ${id}`}</Text>;
}
const routes = {
  '(tabs)/_layout': () => (
    <Tabs screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="updates" />
    </Tabs>
  ),
  '(tabs)/index': Journeys,
  '(tabs)/updates': () => <Text>updates</Text>,
  _layout: () => themed(<Stack />),
  added: () => <AddedMoment destination={null} tripId={null} />,
  invite: Invite,
  'trip/[id]/checklist': () => <Text>checklist</Text>,
  'trip/[id]/index': Trip,
};

const pass = async (ms: number) => {
  for (let part = 0; part < ms; part += 25) await act(async () => jest.advanceTimersByTime(25));
};
const go = (to: () => void) => act(async () => to());
const pages = () => (screen as unknown as { getRouterState: () => { routes: { name: string; state?: { routes: { name: string }[] } }[] } }).getRouterState().routes.flatMap((root) => (root.name === '__root' ? (root.state?.routes ?? []) : [root])).map(({ name }) => name);
/** A tap on a trip's window, its pictures there. */
const openWindow = async (id: string) => {
  const flight = { cardPixelWidth: 1, trip: { cover: null, tripId: id }, tripId: id } as never;
  await go(() => {
    openThrough(flight, () => router.push(`/trip/${id}`));
    picturesDrawn(layerKey(flight));
  });
  await pass(1500);
};

/** What was open before the page that leads back to Journeys, as the router was told of it. */
const BEFORE: Record<string, { start: string; then?: () => Promise<void> }> = {
  'a trip opened through its window': { start: '/', then: () => openWindow('kashmir') },
  'a trip opened from its row': { start: '/', then: () => go(() => router.push('/trip/kashmir')) },
  'a page over such a trip': {
    start: '/',
    then: async () => {
      await openWindow('kashmir');
      await go(() => router.push('/trip/kashmir/checklist'));
    },
  },
  'Journeys alone': { start: '/' },
  'another tab': { start: '/', then: () => go(() => router.push('/updates')) },
  'a trip the app was started into': { start: '/trip/kashmir' },
  'a reminder the app was started from': { start: '/trip/kashmir/checklist' },
};
const press = (name: string) => act(async () => fireEvent.press(screen.getByRole('button', { name })));
/** Every page that leads to Journeys by itself, and how. */
const WAYS: Record<string, { page: string; leave: () => Promise<unknown> }> = {
  'closes a broken invite link': { leave: () => press('Close'), page: '/invite?token=broken' },
  'closes "You’re all set"': { leave: () => press('Close'), page: '/added' },
  'lets "You’re all set" go by itself': { leave: () => pass(1900), page: '/added' },
};

/** One Journeys, nothing under it, and the next trip there and back through its window. */
async function settled() {
  await pass(1200);
  expect(screen).toHavePathname('/');
  expect(pages()).toEqual(['(tabs)']);
  expect(mounted).toBe(1);
  expect(flightStore.get()).toBeNull();
  await openWindow('kashmir');
  expect(screen).toHavePathname('/trip/kashmir');
  expect(flightStore.get()?.phase).toBe('open');
  await go(() => router.back());
  await pass(300);
  expect({ phase: flightStore.get()?.phase, shown: flightMotion.shown.get() }).toEqual({ phase: 'back', shown: 1 });
  await pass(1500);
  expect(screen).toHavePathname('/');
  expect(pages()).toEqual(['(tabs)']);
  expect(flightStore.get()).toBeNull();
}

describe('coming back to Journeys', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mounted = 0;
  });
  afterEach(async () => {
    await go(clearFlight);
    jest.useRealTimers();
  });

  describe.each(Object.entries(WAYS))('when a traveller %s', (_way, { leave, page }) => {
    it.each(Object.entries(BEFORE))('leaves one, from over %s', async (_what, { start, then }) => {
      await renderRouter(routes, { initialUrl: start });
      await then?.();
      await go(() => router.push(page as '/'));
      await leave();
      await settled();
    });

    it('leaves one when the app was started from it', async () => {
      await renderRouter(routes, { initialUrl: page });
      await leave();
      await settled();
    });
  });

  it.each(['/trip/kashmir', '/trip/kashmir/checklist', '/invite?token=broken'])('has one, never the way out of the app, when %s was the start and is closed', async (start) => {
    await renderRouter(routes, { initialUrl: start });
    await go(closeScreen);
    await settled();
  });
});
