import { createAppAuthClient } from '@citius/core';
import { mockKeychain, mockNativeNetwork, openPhone, type Start } from '@citius/core/test/phone';
import type { KeyValueStore } from '@citius/data';
import { act } from '@testing-library/react-native';
import { useEffect } from 'react';

import { AppStoreProvider } from '@/lib/app-store';

import { StaffSessionProvider, useStaffSession } from './session';

type AuthClient = ReturnType<typeof createAppAuthClient> & { getCookie: () => Promise<string> };

/** The app's real gate over the installed Better Auth, Expo and Convex clients. */
const mockPhone: { auth: AuthClient | null; store: KeyValueStore | null } = { auth: null, store: null };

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
jest.mock('@/lib/storage/device-store', () => ({ openDeviceStore: async () => mockPhone.store }));
jest.mock('@/features/expenses/receipt-files', () => ({ deleteAllReceipts: jest.fn() }));
jest.mock('@/features/passports/passport-pdf-file', () => ({ deleteAllPassportPdfs: jest.fn() }));

const STAFF = { name: 'A', roles: ['Tour Manager'], staffId: 'staff_a' };
const DAY_MS = 86_400_000;

/** Opens the app, and records every gate it shows: its kind, and "offline" when it says so. */
async function openGate({ verifiedDaysAgo, ...start }: Omit<Start, 'children' | 'createClient'> & { verifiedDaysAgo?: number }) {
  const store: KeyValueStore = jest.requireActual('@citius/data').createMemoryStore();
  if (verifiedDaysAgo !== undefined) await store.setJSON('session:verifiedStaff', { ...STAFF, verifiedAt: Date.now() - verifiedDaysAgo * DAY_MS });
  mockPhone.store = store;
  const shown: string[] = [];
  const app = { signOut: async () => undefined as void };
  function Gates() {
    const { gate, signOut } = useStaffSession('gate', 'signOut');
    const now = gate.kind === 'staff' && gate.offline ? 'staff offline' : gate.kind;
    useEffect(() => {
      shown.push(now);
    }, [now]);
    useEffect(() => {
      app.signOut = signOut;
    }, [signOut]);
    return null;
  }
  const phone = await openPhone({
    children: (
      <AppStoreProvider fallback={null}>
        <StaffSessionProvider>
          <Gates />
        </StaffSessionProvider>
      </AppStoreProvider>
    ),
    createClient: (options) => (mockPhone.auth = createAppAuthClient(options) as AuthClient),
    queries: { 'crm/staff:getMyPortalAccess': { ...STAFF, allowed: true, email: 'a@example.invalid', permissions: [] } },
    ...start,
  });
  return { app, phone, shown };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('opening Connect signed in, with no session answer saved', () => {
  it('says "Still connecting" over requests that are never answered, and never shows sign-in', async () => {
    const { phone, shown } = await openGate({ link: 'hang', online: true, sessionSaved: false });
    await phone.wait(5 * 60_000);
    expect(shown).toEqual(['loading', 'stalled']);
    phone.link('ok');
    await phone.wait(3 * 60_000);
    expect(shown.at(-1)).toBe('staff');
    expect(shown).not.toContain('signedOut');
    await phone.close();
  });

  it('waits for a slow answer without showing sign-in', async () => {
    const { phone, shown } = await openGate({ answerMs: 40_000, link: 'ok', online: true, sessionSaved: false });
    await phone.wait(100_000);
    expect(shown.at(-1)).toBe('staff');
    expect(shown).not.toContain('signedOut');
    await phone.close();
  });

  it.each([
    ['are never answered', 'hang', ['staff', 'staff offline']],
    ['fail', 'fail', ['staff', 'staff offline']],
  ] as const)('keeps the Offline notice up, without a flicker, while requests %s', async (_what, link, gates) => {
    const { phone, shown } = await openGate({ link, online: true, sessionSaved: false, verifiedDaysAgo: 1 });
    await phone.wait(5 * 60_000);
    expect(shown.filter((gate) => gate !== 'loading')).toEqual(gates);
    phone.link('ok');
    await phone.wait(3 * 60_000);
    expect(shown.at(-1)).toBe('staff');
    await phone.close();
  });

  it('does not go back and forth over failing requests when nothing saved may open', async () => {
    const { phone, shown } = await openGate({ link: 'fail', online: true, sessionSaved: false });
    await phone.wait(5 * 60_000);
    const settled = shown.length;
    await phone.wait(5 * 60_000);
    expect(shown).toHaveLength(settled);
    phone.link('ok');
    await phone.wait(3 * 60_000);
    expect(shown.at(-1)).toBe('staff');
    await phone.close();
  });
});

describe('signing out of Connect while a request is unanswered', () => {
  it.each([
    ['never answered', { link: 'hang' }],
    ['answered 30 s later', { answerMs: 30_000, link: 'ok' }],
  ] as const)('holds when it is %s, and the next person gets their own session', async (_what, network) => {
    const { app, phone, shown } = await openGate({ ...network, online: true, renewalDue: true, verifiedDaysAgo: 1 });
    await phone.wait(10_000);
    phone.link('hang');
    await act(async () => void app.signOut());
    await phone.wait(6_000);
    phone.link('ok');
    phone.answerMs(50);
    await phone.wait(60_000);
    expect(phone.people()).toEqual({ convex: null, cookie: null, saved: null, session: null });
    expect(shown.at(-1)).toBe('signedOut');
    void phone.signIn('B');
    await phone.wait(60_000);
    expect(phone.people()).toEqual({ convex: 'B', cookie: 'B', saved: 'B', session: 'B' });
    await phone.close();
  });

  it('keeps nothing of an answer that lands while the phone is cleared', async () => {
    // The server is asked to end the session first, for up to 5 s.
    const starts = 5_000;
    const kept: number[] = [];
    // A slow keychain, and an answer that lands at every step of the clearing.
    for (let moment = starts; moment <= starts + 500; moment += 20) {
      const { app, phone } = await openGate({ answerMs: 1_000 + moment, keychainMs: 20, link: 'ok', online: true, renewalDue: true, verifiedDaysAgo: 1 });
      await phone.wait(1_000);
      phone.link('hang');
      await act(async () => void app.signOut());
      await phone.wait(9_000);
      if (phone.people().cookie !== null || phone.people().session !== null) kept.push(moment);
      await phone.close();
    }
    expect(kept).toEqual([]);
  }, 30_000);

  it('signs out and wipes the phone though the keychain answers nothing at all', async () => {
    const { app, phone, shown } = await openGate({ link: 'ok', online: true, verifiedDaysAgo: 1 });
    await phone.wait(5_000);
    expect(shown.at(-1)).toBe('staff');
    mockKeychain.dead = true;
    await act(async () => void app.signOut());
    await phone.wait(30_000);
    expect(shown.at(-1)).toBe('signedOut');
    expect(await mockPhone.store!.getJSON('session:verifiedStaff')).toBeNull();
    await phone.close();
  });

  it('holds after the cookie ran out on the phone', async () => {
    const { phone, shown } = await openGate({ cookieMs: 60_000, link: 'ok', online: true, verifiedDaysAgo: 1 });
    await phone.wait(50_000);
    expect(shown.at(-1)).toBe('staff');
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
    expect(phone.people()).toMatchObject({ convex: null, cookie: null });
    expect(shown.at(-1)).toBe('signedOut');
    await phone.close();
  });
});
