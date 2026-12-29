import { type AuthSessionState, createMemoryStore, LiveStore } from '@citius/data';
import { act, render } from '@testing-library/react-native';

import { dropConsentChoices } from '@/features/trips/consent-send';
import { clients } from '@/lib/clients';
import { AppStoreProvider } from '@/lib/app-store';
import { startAppStore } from '@/lib/app-store-boot';
import { logEvent } from '@/lib/safe-log';
import { BOOT_KEYS, LANGUAGE_KEY, PENDING_INVITE_KEY, SAVED_FOR_KEY, TRIPS_KEY } from '@/lib/store-keys';

import type { Gate } from './gate';
import { CustomerSessionProvider, useCustomerSession } from './session';

/** What the auth server and Convex have said so far; a test moves it along. */
const mockServer = {
  convex: { isAuthenticated: false, isLoading: true },
  listeners: new Set<() => void>(),
  session: { data: null, error: null, isPending: true } as AuthSessionState,
  set(next: Partial<{ convex: { isAuthenticated: boolean; isLoading: boolean }; session: AuthSessionState }>) {
    Object.assign(mockServer, next);
    mockServer.listeners.forEach((listener) => listener());
  },
  subscribe(listener: () => void) {
    mockServer.listeners.add(listener);
    return () => mockServer.listeners.delete(listener);
  },
};
/** The session cookie in SecureStore, and whether the start-up read has finished. */
const mockCookie = { readAtBoot: true, stored: true };

jest.mock('@citius/backend/customer', () => ({ customerApi: { ensureMyProfile: { ref: 'ensureMyProfile' } } }));
jest.mock('convex/react', () => ({
  useConvexAuth: () => jest.requireActual('react').useSyncExternalStore(mockServer.subscribe, () => mockServer.convex),
  useMutation: () => mockEnsureProfile,
}));
const mockEnsureProfile = jest.fn(async () => undefined);
jest.mock('@/lib/clients', () => ({
  clients: { auth: { signOut: jest.fn(async () => undefined), useSession: () => jest.requireActual('react').useSyncExternalStore(mockServer.subscribe, () => mockServer.session) } },
}));
/** What was still saved each time the photos went. */
const mockPhotosWent: unknown[] = [];
let mockSavedNow = (): unknown => null;
jest.mock('@/features/feedback/photo-files', () => ({ deleteAllPhotos: () => void mockPhotosWent.push(mockSavedNow()) }));
const mockMapsWent = jest.fn();
const mockWipeDue = jest.fn();
jest.mock('@/features/map/saved-map', () => ({ deleteSavedMaps: () => mockMapsWent(mockSavedNow()), finishWipe: jest.fn(), wipeDue: () => mockWipeDue(mockSavedNow()) }));
let mockOnline = true;
jest.mock('@/lib/network', () => ({ useOnline: () => mockOnline }));
jest.mock('@/features/trips/consent-send', () => ({ dropConsentChoices: jest.fn() }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/lib/auth-storage', () => ({
  clearLocalAuthSession: jest.fn(async () => {
    mockCookie.stored = false;
  }),
}));
jest.mock('@/lib/stored-session', () => ({
  hasStoredSession: async () => mockCookie.stored,
  lastKnownStoredSession: () => (mockCookie.readAtBoot ? mockCookie.stored : null),
}));

const SAVED_TRIPS = { savedAt: 1, shape: 1, value: [{ id: 'bali' }] };

/** Every session the screens saw, in order. */
const seen: { gate: Gate; live: boolean }[] = [];

const signOuts: (() => Promise<void>)[] = [];
const forgets: (() => Promise<void>)[] = [];

function Probe() {
  const { forget, gate, live, signOut } = useCustomerSession();
  signOuts.push(signOut);
  forgets.push(forget);
  seen.push({ gate, live });
  return null;
}

async function openApp(saved: Record<string, unknown>) {
  const disk = createMemoryStore();
  for (const [key, value] of Object.entries(saved)) await disk.setJSON(key, value);
  const live = new LiveStore(disk);
  const store = startAppStore([], async () => {
    await live.preload(BOOT_KEYS);
    return live;
  });
  mockSavedNow = () => live.snapshot(TRIPS_KEY)?.value;
  await act(async () => {
    await store;
  });
  await render(
    <AppStoreProvider fallback={null} store={store}>
      <CustomerSessionProvider>
        <Probe />
      </CustomerSessionProvider>
    </AppStoreProvider>
  );
  return { disk, live };
}

describe('customer session at launch', () => {
  beforeEach(() => {
    seen.length = 0;
    mockPhotosWent.length = 0;
    jest.mocked(logEvent).mockClear();
    Object.assign(mockCookie, { readAtBoot: true, stored: true });
    mockServer.convex = { isAuthenticated: false, isLoading: true };
    mockServer.session = { data: null, error: null, isPending: true };
  });

  it('opens signed in on saved trips on the first render, before the server answers, and goes live once Convex has the token', async () => {
    await openApp({ [TRIPS_KEY]: SAVED_TRIPS });
    expect(seen[0]).toEqual({ gate: { kind: 'signedIn', offline: false }, live: false });
    expect(seen.some(({ gate }) => gate.kind === 'loading')).toBe(false);

    await act(async () => mockServer.set({ convex: { isAuthenticated: true, isLoading: false }, session: { data: { session: {} }, error: null, isPending: false } }));
    expect(seen.at(-1)).toEqual({ gate: { kind: 'signedIn', offline: false }, live: true });
  });

  it('shows sign-in on the first render when no cookie is stored, without waiting on the session check', async () => {
    mockCookie.stored = false;
    await openApp({});
    expect(seen[0]?.gate).toEqual({ kind: 'signedOut' });
  });

  it('signs out and wipes the phone when the server rejects the saved session, keeping the language', async () => {
    const { disk, live } = await openApp({ [LANGUAGE_KEY]: 'hi', [TRIPS_KEY]: SAVED_TRIPS });
    expect(seen[0]?.gate.kind).toBe('signedIn');

    await act(async () => mockServer.set({ convex: { isAuthenticated: false, isLoading: false }, session: { data: null, error: { status: 401 }, isPending: false } }));
    expect(seen.at(-1)?.gate).toEqual({ kind: 'signedOut' });
    expect(logEvent).toHaveBeenCalledWith('session.rejected');
    // Through `clearLocalAuthSession`, which also drops the requests still under way.
    expect(mockCookie.stored).toBe(false);
    expect(live.snapshot(TRIPS_KEY)).toEqual({ value: null });
    expect(await disk.getJSON(TRIPS_KEY)).toBeNull();
    expect(await disk.getJSON(LANGUAGE_KEY)).toBe('hi');
  });

  it('clears trips left on the phone without a cookie (it expired), so whoever signs in next never sees them', async () => {
    mockCookie.stored = false;
    const { disk, live } = await openApp({ [LANGUAGE_KEY]: 'hi', [PENDING_INVITE_KEY]: 'invite-token', [TRIPS_KEY]: SAVED_TRIPS });
    expect(seen[0]?.gate).toEqual({ kind: 'signedOut' });

    await act(async () => {});
    expect(logEvent).toHaveBeenCalledWith('session.leftover-data');
    expect(live.snapshot(TRIPS_KEY)).toEqual({ value: null });
    expect(await disk.getJSON(TRIPS_KEY)).toBeNull();
    expect(await disk.getJSON(LANGUAGE_KEY)).toBe('hi');
    expect(await disk.getJSON(PENDING_INVITE_KEY)).toBe('invite-token');
    expect(seen.every(({ gate }) => gate.kind === 'signedOut')).toBe(true);
  });

  it('keeps the saved trips when the session check fails for want of a connection', async () => {
    const { live } = await openApp({ [TRIPS_KEY]: SAVED_TRIPS });
    await act(async () => mockServer.set({ convex: { isAuthenticated: false, isLoading: false }, session: { data: null, error: new TypeError('Network request failed'), isPending: false } }));
    expect(seen.at(-1)).toEqual({ gate: { kind: 'signedIn', offline: false }, live: false });
    expect(live.snapshot(TRIPS_KEY)).toEqual({ value: SAVED_TRIPS });
  });

  it('waits for the server when a cookie is stored but nothing is saved', async () => {
    await openApp({});
    expect(seen[0]?.gate).toEqual({ kind: 'loading' });
  });

  // Unsent feedback photos are files beside the store; they go after it, once nothing can be kept for this traveller.
  it('deletes the feedback photos at sign-out, after the saved trips', async () => {
    await openApp({ [TRIPS_KEY]: SAVED_TRIPS });
    expect(mockPhotosWent).toEqual([]);
    await act(async () => signOuts.at(-1)?.());
    expect(mockPhotosWent).toEqual([null]);
  });

  it('deletes the saved maps at sign-out, after the saved trips, so the next person on the phone finds none', async () => {
    mockMapsWent.mockClear();
    mockWipeDue.mockClear();
    await openApp({ [TRIPS_KEY]: SAVED_TRIPS });
    expect(mockMapsWent).not.toHaveBeenCalled();
    await act(async () => signOuts.at(-1)?.());
    expect(mockMapsWent.mock.calls).toEqual([[null]]);
    // Said to be due while the trips are still there: cut short in between, the next start knows of it.
    expect(mockWipeDue.mock.calls).toEqual([[SAVED_TRIPS]]);
  });

  it('deletes them too when the session was rejected, or ran out on the phone', async () => {
    await openApp({ [TRIPS_KEY]: SAVED_TRIPS });
    await act(async () => mockServer.set({ convex: { isAuthenticated: false, isLoading: false }, session: { data: null, error: { status: 401 }, isPending: false } }));
    expect(mockPhotosWent).toEqual([null]);
    mockCookie.stored = false;
    await openApp({ [TRIPS_KEY]: SAVED_TRIPS });
    await act(async () => {});
    expect(mockPhotosWent).toEqual([null, null]);
  });
});

describe('a consent choice on its way', () => {
  const signedInAs = (id: string) => ({ data: { session: { id: `session-${id}` }, user: { id } }, error: null, isPending: false });
  const openSignedIn = async () => {
    const app = await openApp({ [SAVED_FOR_KEY]: 'parent', [TRIPS_KEY]: SAVED_TRIPS });
    await act(async () => mockServer.set({ convex: { isAuthenticated: true, isLoading: false }, session: signedInAs('parent') }));
    expect(seen.at(-1)).toEqual({ gate: { kind: 'signedIn', offline: false }, live: true });
    jest.mocked(dropConsentChoices).mockClear();
    return app;
  };
  beforeEach(() => {
    seen.length = 0;
    mockOnline = true;
    mockServer.convex = { isAuthenticated: false, isLoading: true };
    mockServer.session = { data: null, error: null, isPending: true };
    Object.assign(mockCookie, { readAtBoot: true, stored: true });
  });

  it('is dropped the moment the traveller signs out, while the server call still hangs', async () => {
    const { live } = await openSignedIn();
    let answer: () => void = () => undefined;
    jest.mocked(clients!.auth.signOut).mockReturnValueOnce(new Promise<undefined>((resolve) => (answer = () => resolve(undefined))) as never);
    let signedOut: Promise<void> | undefined;
    await act(async () => void (signedOut = signOuts.at(-1)?.()));
    expect(dropConsentChoices).toHaveBeenCalled();
    // The phone is not cleared yet: the drop did not wait for it.
    expect(live.snapshot(TRIPS_KEY)).toEqual({ value: SAVED_TRIPS });
    await act(async () => {
      answer();
      await signedOut;
    });
  });

  it('is dropped when the account was deleted', async () => {
    await openSignedIn();
    await act(async () => forgets.at(-1)?.());
    expect(dropConsentChoices).toHaveBeenCalled();
  });

  it('is dropped when someone else signs in over the parent', async () => {
    await openSignedIn();
    await act(async () => mockServer.set({ session: signedInAs('someone-else') }));
    expect(dropConsentChoices).toHaveBeenCalled();
  });

  it('goes on when the network is lost, and while Convex swaps the token for an email link', async () => {
    await openSignedIn();
    mockOnline = false;
    await act(async () => mockServer.set({ session: { ...mockServer.session } }));
    expect(seen.at(-1)?.gate).toEqual({ kind: 'signedIn', offline: true });
    mockOnline = true;
    await act(async () => mockServer.set({ convex: { isAuthenticated: false, isLoading: true } }));
    expect(seen.at(-1)).toEqual({ gate: { kind: 'signedIn', offline: false }, live: false });
    await act(async () => mockServer.set({ convex: { isAuthenticated: true, isLoading: false } }));
    expect(dropConsentChoices).not.toHaveBeenCalled();
  });
});
