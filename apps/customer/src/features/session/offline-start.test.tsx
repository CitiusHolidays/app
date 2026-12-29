import { customerApi } from '@citius/backend/customer';
import { createCustomerAuthClient } from '@citius/core';
import { mockKeychain, mockNativeNetwork, openPhone, type Start } from '@citius/core/test/phone';
import { createMemoryStore, LiveStore } from '@citius/data';
import { act, screen } from '@testing-library/react-native';
import { type ReactNode, useEffect } from 'react';

import Invite from '@/app/invite';
import { AppStoreProvider } from '@/lib/app-store';
import { startAppStore } from '@/lib/app-store-boot';
import { BOOT_KEYS, TRIPS_KEY } from '@/lib/store-keys';
import { themed } from '@/test/render';

import { useTrips } from '@/features/trips/use-trips';

import { shellView } from './gate';
import { CustomerSessionProvider, useCustomerSession } from './session';

type AuthClient = ReturnType<typeof createCustomerAuthClient> & { getCookie: () => Promise<string> };

/** The app's real session and invite screen over the installed Better Auth, Expo and Convex clients. */
const mockPhone: { auth: AuthClient | null } = { auth: null };

jest.mock('expo-network/build/ExpoNetwork', () => ({
  __esModule: true,
  get default() {
    return mockNativeNetwork;
  },
}));
jest.mock('expo-linking', () => ({ createURL: (path: string) => `test://${path}` }));
jest.mock('expo-secure-store', () => ({
  deleteItemAsync: (key: string) => mockKeychain.deleteItemAsync(key),
  getItemAsync: (key: string) => mockKeychain.getItemAsync(key),
}));
jest.mock('@/lib/clients', () => ({
  APP_SCHEME: 'test',
  clients: {
    auth: {
      get $store() {
        return mockPhone.auth!.$store;
      },
      getCookie: () => mockPhone.auth!.getCookie(),
      signOut: () => mockPhone.auth!.signOut(),
      useSession: () => mockPhone.auth!.useSession(),
    },
  },
}));
jest.mock('@/features/feedback/photo-files', () => ({ deleteAllPhotos: jest.fn() }));
jest.mock('expo-router', () => ({
  Redirect: () => null,
  router: { back: jest.fn(), canGoBack: () => false, replace: jest.fn() },
  useLocalSearchParams: () => ({ token: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123-_6' }),
}));
jest.mock('@/features/trips/reference-now', () => ({ useReferenceNow: () => 0 }));
jest.mock('@/components/invite-added', () => ({ AddedMoment: () => null }));
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/components/round-button', () => ({ RoundBackButton: () => null }));
jest.mock('@/components/skeletons', () => ({ InviteSkeleton: () => null }));
jest.mock('@citius/ui', () => {
  const { View } = jest.requireActual('react-native');
  return { ...jest.requireActual('@citius/ui'), Pop: View, Rise: View };
});
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/i18n/i18n', () => {
  const { en } = jest.requireActual('@/i18n/locales/en');
  const t = (key: string, vars: Record<string, string> = {}) =>
    (en[key] as string).replace(/\{(\w+)\}/g, (_match: string, name: string) => vars[name] ?? '');
  return { useI18n: () => ({ dayRange: () => '1 Dec – 5 Dec 2026', t, tn: (_key: string, count: number) => `${count} nights` }) };
});

const SAVED_TRIPS = { savedAt: 1, shape: 1, value: [{ id: 'bali' }] };
const INVITE = {
  firstName: 'Asha',
  minors: [],
  status: 'valid',
  trip: { cover: null, destination: 'Bali', travelEndDate: '2026-12-05', travelStartDate: '2026-12-01' },
};
const nameOf = ({ module, name }: { module: string; name: string }) => `${module}:${name}`;
const OFFLINE_NOTE = 'You’re offline. Connect to the internet to see this invite.';

/** Opens the app on trips saved earlier, and records every gate it shows. */
async function openCitius({ trips = true, ...start }: Omit<Start, 'children' | 'createClient'> & { trips?: boolean }, content: ReactNode = null) {
  const disk = createMemoryStore();
  if (trips) await disk.setJSON(TRIPS_KEY, SAVED_TRIPS);
  const live = new LiveStore(disk);
  await live.preload(BOOT_KEYS);
  const store = startAppStore([], async () => live);
  await store;
  const shown: string[] = [];
  const app = { forget: async () => undefined as void, signOut: async () => undefined as void };
  function Gates() {
    const { forget, gate, signOut } = useCustomerSession();
    const now = gate.kind === 'signedIn' && gate.offline ? 'signedIn offline' : gate.kind;
    useEffect(() => {
      shown.push(now);
    }, [now]);
    useEffect(() => {
      Object.assign(app, { forget, signOut });
    }, [forget, signOut]);
    return null;
  }
  const phone = await openPhone({
    children: themed(
      <AppStoreProvider fallback={null} store={store}>
        <CustomerSessionProvider>
          <Gates />
          {content}
        </CustomerSessionProvider>
      </AppStoreProvider>
    ),
    createClient: (options) => (mockPhone.auth = createCustomerAuthClient(options) as AuthClient),
    queries: {
      [nameOf(customerApi.getMyProfile)]: { email: 'asha@example.invalid', name: 'Asha', phoneNumber: '' },
      [nameOf(customerApi.previewInvite)]: INVITE,
    },
    ...start,
  });
  return { app, disk, phone, shown };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('opening Citius signed in, with no session answer saved', () => {
  it.each([
    ['are never answered', { link: 'hang' }],
    ['are slow', { answerMs: 60_000, link: 'ok' }],
    ['fail', { link: 'fail' }],
  ] as const)('keeps the saved trips and one steady Offline notice while requests %s', async (_what, network) => {
    const { phone, shown } = await openCitius({ ...network, online: true, sessionSaved: false });
    await phone.wait(100_000);
    expect(shown.filter((gate) => gate !== 'loading')).toEqual(['signedIn', 'signedIn offline']);
    phone.link('ok');
    await phone.wait(3 * 60_000);
    expect(shown.at(-1)).toBe('signedIn');
    expect(shown).not.toContain('signedOut');
    await phone.close();
  });
});

describe('an invite link opened without network', () => {
  it.each([true, false])('shows the invite by itself once the network is back (session answer saved: %s)', async (sessionSaved) => {
    const { phone } = await openCitius({ link: 'fail', online: false, sessionSaved }, <Invite />);
    await phone.wait(20_000);
    expect(screen.getByText(OFFLINE_NOTE)).toBeVisible();
    // The first requests after the switch are never answered, as on the phone that stayed offline.
    phone.link('hang');
    await phone.report(true, true);
    await phone.wait(5_000);
    phone.link('ok');
    await phone.wait(90_000);
    expect(screen.queryByText(OFFLINE_NOTE)).toBeNull();
    expect(screen.getByText('Hello Asha')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Accept invite' })).toBeOnTheScreen();
    await phone.close();
  });
});

describe('clearing Citius while a request is unanswered', () => {
  const NOBODY = { convex: null, cookie: null, saved: null, session: null };

  it.each(['signOut', 'forget'] as const)('holds after %s, though the first answers come later', async (way) => {
    const { app, phone, shown } = await openCitius({ answerMs: 30_000, link: 'ok', online: true, renewalDue: true });
    await phone.wait(10_000);
    phone.link('hang');
    await act(async () => void app[way]());
    await phone.wait(6_000);
    phone.link('ok');
    phone.answerMs(50);
    await phone.wait(60_000);
    expect(phone.people()).toEqual(NOBODY);
    expect(shown.at(-1)).toBe('signedOut');
    void phone.signIn('B');
    await phone.wait(60_000);
    expect(phone.people()).toEqual({ convex: 'B', cookie: 'B', saved: 'B', session: 'B' });
    await phone.close();
  });

  it.each([
    // The server is asked to end the session first, for up to 5 s.
    ['signOut', 5_000],
    ['forget', 0],
  ] as const)('keeps nothing of an answer that lands while %s clears the phone', async (way, starts) => {
    const kept: number[] = [];
    // A slow keychain, and an answer that lands at every step of the clearing.
    for (let moment = starts; moment <= starts + 500; moment += 20) {
      const { app, phone } = await openCitius({ answerMs: 1_000 + moment, keychainMs: 20, link: 'ok', online: true, renewalDue: true });
      await phone.wait(1_000);
      phone.link('hang');
      await act(async () => void app[way]());
      await phone.wait(9_000);
      if (phone.people().cookie !== null || phone.people().session !== null) kept.push(moment);
      await phone.close();
    }
    expect(kept).toEqual([]);
  }, 30_000);

  it('ends, and wipes the saved trips, though the keychain never finishes a write', async () => {
    const { app, disk, phone, shown } = await openCitius({ answerMs: 3_000, link: 'ok', online: true, renewalDue: true });
    await phone.wait(2_750);
    mockKeychain.hold = 'session_token';
    await phone.wait(500);
    expect(mockKeychain.land).not.toBeNull();
    await act(async () => void app.signOut());
    await phone.wait(20_000);
    expect(shown.at(-1)).toBe('signedOut');
    expect(await disk.getJSON(TRIPS_KEY)).toBeNull();
    mockKeychain.land!();
    await phone.wait(60_000);
    expect(phone.people()).toEqual(NOBODY);
    await phone.close();
  });

  it('holds after the server refused the session', async () => {
    const { phone, shown } = await openCitius({ answerMs: 40_000, link: 'ok', online: true, renewalDue: true });
    await phone.wait(5_000);
    // The repeat after 20 s is refused; the first token request is still to be answered, at 40 s.
    phone.answerMs(50);
    phone.server('refuses');
    await phone.wait(20_000);
    expect(shown.at(-1)).toBe('signedOut');
    phone.server('ok');
    await phone.wait(60_000);
    expect(phone.people()).toEqual(NOBODY);
    await phone.close();
  });

  it.each([true, false])('holds after the cookie ran out on the phone (trips saved: %s)', async (trips) => {
    const { phone, shown } = await openCitius({ trips, cookieMs: 60_000, link: 'ok', online: true });
    await phone.wait(50_000);
    expect(shown.at(-1)).toBe('signedIn');
    // Sent with the cookie and not answered; the token refresh after 15 minutes finds it gone.
    phone.link('hang');
    await phone.background();
    await phone.foreground();
    await phone.wait(1_000);
    await phone.report(false, false);
    phone.link('ok');
    phone.answerMs(20_000);
    await phone.wait(16 * 60_000);
    expect(shown.at(-1)).toBe('signedOut');
    phone.renewalDue(true);
    phone.answerMs(50);
    await phone.report(true, true);
    await phone.wait(3 * 60_000);
    // What an expired session leaves on the phone is no use to anyone; the cookie must stay gone.
    expect(phone.people()).toMatchObject({ convex: null, cookie: null });
    expect(shown.at(-1)).toBe('signedOut');
    await phone.close();
  });
});

describe('someone else signing in over a live Citius', () => {
  /** Whose trips are on screen, with who is signed in at that moment. */
  const seen: { person: string | null; trips: string }[] = [];
  let personNow = (): string | null => null;
  function TripsShown() {
    const { data } = useTrips();
    const trips = JSON.stringify(data ?? null);
    useEffect(() => {
      seen.push({ person: personNow(), trips });
    });
    return null;
  }
  /** As the app's shell does: no screens while the session is being ended. */
  function Shell() {
    const { gate, signingOut } = useCustomerSession();
    return shellView({ gate, shownBefore: true, signingOut }) === 'loading' ? null : <TripsShown />;
  }
  const tripsOf = (person: string | null) => (person ? [{ id: `trip-${person}` }] : []);

  it.each([
    ['works', 'ok', null],
    ['dies right after', 'hang', null],
    ['dies right after, and a keychain write never ends', 'hang', 'session_token'],
    ['works, and a keychain write never ends', 'ok', 'session_token'],
    ['works, and saving the session never ends', 'ok', 'user-B'],
  ] as const)("never shows them the first person's trips: the network %s", async (_what, link, hold) => {
    seen.length = 0;
    const { disk, phone } = await openCitius(
      { link: 'ok', online: true, queries: { [nameOf(customerApi.listMyTrips)]: tripsOf }, renewalDue: true },
      <Shell />
    );
    personNow = () => phone.people().session;
    await phone.wait(20_000);
    expect(seen.at(-1)).toEqual({ person: 'A', trips: JSON.stringify(tripsOf('A')) });
    mockKeychain.hold = hold;
    await act(async () => void phone.openLink('B'));
    // The link's own request is on its way; this is for the ones after it.
    phone.link(link);
    await phone.wait(60_000);
    // In the keychain too, so the next start of the app does not open as A.
    expect(phone.people()).toMatchObject({ cookie: 'B', session: 'B' });
    expect(seen.filter(({ person, trips }) => person === 'B' && trips.includes('trip-A'))).toEqual([]);
    expect(JSON.stringify(await disk.getJSON(TRIPS_KEY))).not.toContain('trip-A');
    if (link === 'ok') expect(seen.at(-1)).toEqual({ person: 'B', trips: JSON.stringify(tripsOf('B')) });
    mockKeychain.land?.();
    await phone.wait(5_000);
    expect(phone.people().cookie).toBe('B');
    await phone.close();
  });

  it('keeps what is saved when the same person signs in again', async () => {
    const { disk, phone } = await openCitius({ link: 'ok', online: true });
    await phone.wait(5_000);
    await disk.setJSON('checklist:kept', 'mine');
    await act(async () => void phone.openLink('A'));
    await phone.wait(20_000);
    expect(phone.people().session).toBe('A');
    expect(await disk.getJSON('checklist:kept')).toBe('mine');
    await phone.close();
  });

  it('signs out and wipes the trips though the keychain answers nothing at all', async () => {
    const { app, disk, phone, shown } = await openCitius({ link: 'ok', online: true });
    await phone.wait(5_000);
    mockKeychain.dead = true;
    await act(async () => void app.signOut());
    await phone.wait(30_000);
    expect(shown.at(-1)).toBe('signedOut');
    expect(await disk.getJSON(TRIPS_KEY)).toBeNull();
    await phone.close();
  });
});
