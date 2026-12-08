import { useNow } from '@citius/core/clock';
import { type KeyValueStore, SERVER_STALL_MS } from '@citius/data';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { Profiler, useEffect } from 'react';
import { Text } from 'react-native';

import { AppStoreProvider } from '@/lib/app-store';

import { StaffSessionProvider, useStaffSession } from './session';

const tmAccess = (staffId: string, roles = ['Tour Manager']) => ({
  allowed: true,
  email: `${staffId}@example.test`,
  name: `Synthetic ${staffId}`,
  permissions: [],
  roles,
  staffId,
});

const mockAuth = { access: undefined as unknown, isAuthenticated: true, isLoading: false };
const mockSession = { data: { session: { id: 's' } } as unknown, error: null as unknown, isPending: false };
const mockSignOut = jest.fn(async () => undefined);
const mockClearLocalAuthSession = jest.fn(async () => undefined);
const mockDeleteAllReceipts = jest.fn();
const mockDeleteAllPassportPdfs = jest.fn();
let mockStore: KeyValueStore;

jest.mock('convex/react', () => ({
  useConvexAuth: () => ({ isAuthenticated: mockAuth.isAuthenticated, isLoading: mockAuth.isLoading }),
  useQuery: (_ref: unknown, args: unknown) => (args === 'skip' ? undefined : mockAuth.access),
}));
jest.mock('@/lib/clients', () => ({
  APP_SCHEME: 'citiusconnect',
  clients: {
    auth: {
      $store: { notify: () => undefined },
      getCookie: async () => 'better-auth.session_token=synthetic',
      signOut: () => mockSignOut(),
      useSession: () => mockSession,
    },
  },
}));
jest.mock('@/lib/auth-storage', () => ({ clearLocalAuthSession: () => mockClearLocalAuthSession() }));
jest.mock('@/features/expenses/receipt-files', () => ({ deleteAllReceipts: () => mockDeleteAllReceipts() }));
jest.mock('@/features/passports/passport-pdf-file', () => ({ deleteAllPassportPdfs: () => mockDeleteAllPassportPdfs() }));
jest.mock('@/lib/network', () => ({ useOnline: () => true }));
jest.mock('@/lib/storage/device-store', () => ({ openDeviceStore: async () => mockStore }));

const handles: { session: ReturnType<typeof useStaffSession> | null } = { session: null };
function Probe() {
  const session = useStaffSession();
  useEffect(() => {
    handles.session = session;
  });
  return <Text>{`gate:${session.gate.kind}`}</Text>;
}

async function renderSession() {
  return render(
    <AppStoreProvider fallback={null}>
      <StaffSessionProvider>
        <Probe />
      </StaffSessionProvider>
    </AppStoreProvider>
  );
}

beforeEach(async () => {
  mockStore = jest.requireActual('@citius/data').createMemoryStore();
  mockAuth.access = undefined;
  mockAuth.isAuthenticated = true;
  mockAuth.isLoading = false;
  mockSession.data = { session: { id: 's' } };
  mockSession.error = null;
  mockSignOut.mockReset().mockResolvedValue(undefined);
  mockClearLocalAuthSession.mockClear();
  mockDeleteAllReceipts.mockClear();
  mockDeleteAllPassportPdfs.mockClear();
});

describe('staff session', () => {
  it("wipes the previous tour manager's data before showing anything to a different one", async () => {
    await mockStore.setJSON('session:verifiedStaff', { name: 'A', roles: ['Tour Manager'], staffId: 'staff_a', verifiedAt: 1 });
    await mockStore.setJSON('pack:jc_a', { roster: ['someone on trip A'] });
    await mockStore.setJSON('outbox:expenses', [{ id: 'exp_a' }]);
    mockAuth.access = tmAccess('staff_b');
    await renderSession();
    expect(await screen.findByText('gate:staff')).toBeOnTheScreen();
    expect(await mockStore.getJSON('pack:jc_a')).toBeNull();
    expect(await mockStore.getJSON('outbox:expenses')).toBeNull();
    expect(mockDeleteAllReceipts).toHaveBeenCalled();
    expect(mockDeleteAllPassportPdfs).toHaveBeenCalled();
    expect(await mockStore.getJSON('session:verifiedStaff')).toMatchObject({ staffId: 'staff_b' });
  });

  it('deletes any passport view file left by a crash as soon as the app starts', async () => {
    await mockStore.setJSON('session:verifiedStaff', { name: 'A', roles: ['Tour Manager'], staffId: 'staff_a', verifiedAt: 1 });
    mockAuth.access = tmAccess('staff_a');
    await renderSession();
    expect(await screen.findByText('gate:staff')).toBeOnTheScreen();
    // Same tour manager: nothing else is wiped, but a leftover passport file never survives a start.
    expect(mockDeleteAllReceipts).not.toHaveBeenCalled();
    expect(mockDeleteAllPassportPdfs).toHaveBeenCalledTimes(1);
  });

  it("keeps the same tour manager's data and refreshes the saved roles and time", async () => {
    await mockStore.setJSON('session:verifiedStaff', { name: 'A', roles: ['Tour Manager'], staffId: 'staff_a', verifiedAt: 1 });
    await mockStore.setJSON('pack:jc_a', { roster: [] });
    mockAuth.access = tmAccess('staff_a', ['Tour Manager', 'Operations']);
    await renderSession();
    expect(await screen.findByText('gate:staff')).toBeOnTheScreen();
    await waitFor(async () =>
      expect(await mockStore.getJSON('session:verifiedStaff')).toMatchObject({ roles: ['Tour Manager', 'Operations'] })
    );
    const saved = await mockStore.getJSON<{ verifiedAt: number }>('session:verifiedStaff');
    expect(saved?.verifiedAt).toBeGreaterThan(1);
    expect(await mockStore.getJSON('pack:jc_a')).toEqual({ roster: [] });
  });

  it('wipes the cached verification and data when the account is no longer staff', async () => {
    await mockStore.setJSON('session:verifiedStaff', { name: 'A', roles: ['Tour Manager'], staffId: 'staff_a', verifiedAt: 1 });
    await mockStore.setJSON('pack:jc_a', { roster: [] });
    mockAuth.access = { ...tmAccess('staff_a'), allowed: false, reason: 'NOT_STAFF', roles: [], staffId: undefined };
    await renderSession();
    expect(await screen.findByText('gate:notStaff')).toBeOnTheScreen();
    await waitFor(async () => expect(await mockStore.getJSON('session:verifiedStaff')).toBeNull());
    expect(await mockStore.getJSON('pack:jc_a')).toBeNull();
  });

  it('wipes the cached verification when the tour manager role is removed', async () => {
    await mockStore.setJSON('session:verifiedStaff', { name: 'A', roles: ['Tour Manager'], staffId: 'staff_a', verifiedAt: 1 });
    mockAuth.access = tmAccess('staff_a', ['Accounts']);
    await renderSession();
    expect(await screen.findByText('gate:notTourManager')).toBeOnTheScreen();
    await waitFor(async () => expect(await mockStore.getJSON('session:verifiedStaff')).toBeNull());
  });

  it('keeps a tour manager in offline mode on a captive network, but not once the server rejects the session', async () => {
    await mockStore.setJSON('session:verifiedStaff', { name: 'A', roles: ['Tour Manager'], staffId: 'staff_a', verifiedAt: Date.now() });
    // The device reports a connection (useOnline is true), but the token request failed.
    mockAuth.isAuthenticated = false;
    mockSession.error = new TypeError('Network request failed');
    const view = await renderSession();
    expect(await screen.findByText('gate:staff')).toBeOnTheScreen();

    mockSession.data = null;
    mockSession.error = { status: 401 };
    await view.rerender(
      <AppStoreProvider fallback={null}>
        <StaffSessionProvider>
          <Probe />
        </StaffSessionProvider>
      </AppStoreProvider>
    );
    expect(await screen.findByText('gate:signedOut')).toBeOnTheScreen();
  });

  it('signs out offline: the local session and all data are deleted even though the server is unreachable', async () => {
    await mockStore.setJSON('session:verifiedStaff', { name: 'A', roles: ['Tour Manager'], staffId: 'staff_a', verifiedAt: Date.now() });
    await mockStore.setJSON('pack:jc_a', { roster: [] });
    mockAuth.isAuthenticated = false;
    mockSession.error = new TypeError('Network request failed');
    mockSignOut.mockRejectedValue(new TypeError('Network request failed'));
    await renderSession();
    expect(await screen.findByText('gate:staff')).toBeOnTheScreen();
    mockDeleteAllPassportPdfs.mockClear();
    await act(async () => {
      await handles.session?.signOut();
    });
    expect(mockSignOut).toHaveBeenCalled();
    expect(mockClearLocalAuthSession).toHaveBeenCalled();
    expect(await mockStore.getJSON('pack:jc_a')).toBeNull();
    expect(await mockStore.getJSON('session:verifiedStaff')).toBeNull();
    expect(mockDeleteAllReceipts).toHaveBeenCalled();
    expect(mockDeleteAllPassportPdfs).toHaveBeenCalled();
  });

  it('says the server is not answering after a sign-in, with a way to try again, instead of spinning for ever', async () => {
    jest.useFakeTimers();
    try {
      await mockStore.setJSON('session:needsServerCheck', true);
      await mockStore.setJSON('session:verifiedStaff', { name: 'A', roles: ['Tour Manager'], staffId: 'staff_a', verifiedAt: Date.now() });
      const view = await renderSession();
      expect(await screen.findByText('gate:loading')).toBeOnTheScreen();
      await act(async () => {
        jest.advanceTimersByTime(SERVER_STALL_MS);
      });
      expect(screen.getByText('gate:stalled')).toBeOnTheScreen();

      await act(async () => {
        handles.session?.retry();
      });
      expect(screen.getByText('gate:loading')).toBeOnTheScreen();

      // The server answers at last.
      mockAuth.access = tmAccess('staff_a');
      await view.rerender(
        <AppStoreProvider fallback={null}>
          <StaffSessionProvider>
            <Probe />
          </StaffSessionProvider>
        </AppStoreProvider>
      );
      expect(await screen.findByText('gate:staff')).toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not re-render the provider or any consumer when the minute clock ticks', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    try {
      await mockStore.setJSON('session:verifiedStaff', { name: 'A', roles: ['Tour Manager'], staffId: 'staff_a', verifiedAt: Date.now() });
      mockAuth.access = tmAccess('staff_a');
      const sessionRenders = jest.fn();
      const clockRenders = jest.fn();
      function SignOutReader() {
        const { signOut } = useStaffSession('signOut');
        return <Text>{`signOut:${typeof signOut}`}</Text>;
      }
      function MinuteReader() {
        return <Text>{`now:${useNow()}`}</Text>;
      }
      await render(
        <>
          <Profiler id="session" onRender={sessionRenders}>
            <AppStoreProvider fallback={null}>
              <StaffSessionProvider>
                <Probe />
                <SignOutReader />
              </StaffSessionProvider>
            </AppStoreProvider>
          </Profiler>
          <Profiler id="clock" onRender={clockRenders}>
            <MinuteReader />
          </Profiler>
        </>
      );
      expect(await screen.findByText('gate:staff')).toBeOnTheScreen();
      // Let the verification write and its re-render finish.
      await act(async () => {
        for (let round = 0; round < 20; round += 1) await new Promise<void>((resolve) => setImmediate(() => resolve()));
      });
      const sessionBefore = sessionRenders.mock.calls.length;
      const clockBefore = clockRenders.mock.calls.length;

      await act(async () => {
        jest.advanceTimersByTime(3 * 60_000);
      });
      // The clock did tick (three minute boundaries), and nothing under the session re-rendered.
      expect(clockRenders.mock.calls.length).toBe(clockBefore + 3);
      expect(sessionRenders.mock.calls.length).toBe(sessionBefore);
      expect(screen.getByText('gate:staff')).toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps the saved trip open, never back to loading, while a cold start signs in to the server', async () => {
    // A cold start with a recent verification: the saved trip opens at once, before Convex has its
    // token (the splash must not wait on a slow link).
    await mockStore.setJSON('session:verifiedStaff', { name: 'A', roles: ['Tour Manager'], staffId: 'staff_a', verifiedAt: Date.now() });
    mockAuth.isAuthenticated = false;
    mockAuth.isLoading = true;
    const seen: string[] = [];
    function History() {
      const { gate } = useStaffSession('gate');
      useEffect(() => {
        seen.push(gate.kind);
      }, [gate.kind]);
      return null;
    }
    const tree = () => (
      <AppStoreProvider fallback={null}>
        <StaffSessionProvider>
          <Probe />
          <History />
        </StaffSessionProvider>
      </AppStoreProvider>
    );
    const view = await render(tree());
    expect(await screen.findByText('gate:staff')).toBeOnTheScreen();

    // Convex signs in; the access query has not answered yet.
    mockAuth.isLoading = false;
    mockAuth.isAuthenticated = true;
    await view.rerender(tree());
    // Then it answers.
    mockAuth.access = tmAccess('staff_a');
    await view.rerender(tree());
    await waitFor(async () => expect(await mockStore.getJSON<{ verifiedAt: number }>('session:verifiedStaff')).toMatchObject({ staffId: 'staff_a' }));
    await act(async () => {
      for (let round = 0; round < 10; round += 1) await new Promise<void>((resolve) => setImmediate(() => resolve()));
    });

    expect(screen.getByText('gate:staff')).toBeOnTheScreen();
    // Once open, the signed-in app stays mounted: a 'loading' here unmounts every screen (the blank
    // frame and replayed entrances on a cold start).
    expect(seen.slice(seen.indexOf('staff'))).toEqual(['staff']);
  });

  it("requires the server to confirm whoever signs in next once the sign-in screen shows", async () => {
    mockAuth.isAuthenticated = false;
    mockSession.data = null;
    await renderSession();
    expect(await screen.findByText('gate:signedOut')).toBeOnTheScreen();
    await waitFor(async () => expect(await mockStore.getJSON('session:needsServerCheck')).toBe(true));
  });
});
