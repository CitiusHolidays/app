import type { KeyValueStore } from '@citius/data';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { getFunctionName } from 'convex/server';
import { ConvexError } from 'convex/values';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { AppStoreProvider } from '@/lib/app-store';

import { FieldSyncProvider, useFieldSync } from './field-sync-context';
import { enqueuePush, type FieldPush, fieldItemKey, fieldItemsPrefix, fieldOutboxKey, type SyncItem, syncKey } from './queue';

let mockStore: KeyValueStore;
const mockSession = { online: true, staffId: 'staff_1' };
const mockMutation = jest.fn();

jest.mock('@/lib/storage/device-store', () => ({ openDeviceStore: async () => mockStore }));
jest.mock('@/features/gate/session', () => ({
  useStaffSession: () => ({
    gate: { kind: 'staff', offline: false, staff: { name: 'T', roles: ['Tour Manager'], staffId: mockSession.staffId } },
    online: mockSession.online,
  }),
}));
const mockConvex = { mutation: (...args: unknown[]) => mockMutation(...args) };
jest.mock('convex/react', () => ({ useConvex: () => mockConvex }));

function stop(present: string[], clientUpdatedAt: number): FieldPush {
  return {
    args: { clientStopId: 'stop-1', clientUpdatedAt, day: '2026-11-06', jobCardId: 'jc_1', label: 'Start of day', presentTravellerIds: present, startedAt: 1 },
    kind: 'headcountStop',
  };
}

const handles: { sync: ReturnType<typeof useFieldSync> | null } = { sync: null };
function Probe() {
  const sync = useFieldSync();
  useEffect(() => {
    handles.sync = sync;
  });
  return <Text>{`items:${sync.items.map((item) => item.status).join(',') || 'none'}`}</Text>;
}

async function renderApp() {
  return render(
    <AppStoreProvider fallback={null}>
      <FieldSyncProvider>
        <Probe />
      </FieldSyncProvider>
    </AppStoreProvider>
  );
}

/** The queue as the store holds it: one row per item. */
const storedRows = async () => (await mockStore.entries<SyncItem>(fieldItemsPrefix)).map(([, item]) => item);

const pushedNames = () => mockMutation.mock.calls.map(([ref]) => getFunctionName(ref as Parameters<typeof getFunctionName>[0]));

beforeEach(() => {
  mockStore = jest.requireActual('@citius/data').createMemoryStore();
  mockSession.online = true;
  mockSession.staffId = 'staff_1';
  mockMutation.mockReset();
  mockMutation.mockResolvedValue({ applied: true, id: 'srv_1', ignoredTravellerIds: 0 });
  handles.sync = null;
});

describe('field sync provider', () => {
  it('keeps changes made offline on disk, and after an app kill sends only the latest state', async () => {
    mockSession.online = false;
    const first = await renderApp();
    await screen.findByText('items:none');
    await act(async () => handles.sync?.enqueue(stop(['t_1'], 10)));
    await act(async () => handles.sync?.enqueue(stop(['t_1', 't_2'], 11)));
    expect(await screen.findByText('items:pending')).toBeOnTheScreen();
    expect(mockMutation).not.toHaveBeenCalled();
    expect(await storedRows()).toHaveLength(1);
    await first.unmount();

    // The app is started again later, with a connection.
    mockSession.online = true;
    await renderApp();
    expect(await screen.findByText('items:synced')).toBeOnTheScreen();
    expect(pushedNames()).toEqual(['crm/fieldSync:pushHeadcountStop']);
    expect(mockMutation.mock.calls[0]?.[1]).toEqual(stop(['t_1', 't_2'], 11).args);
  });

  it('sends a push again after the app was killed while it was in flight', async () => {
    mockMutation.mockReturnValueOnce(new Promise(() => undefined));
    const first = await renderApp();
    await screen.findByText('items:none');
    await act(async () => handles.sync?.enqueue(stop(['t_1'], 10)));
    await waitFor(() => expect(mockMutation).toHaveBeenCalledTimes(1));
    await first.unmount();

    await renderApp();
    expect(await screen.findByText('items:synced')).toBeOnTheScreen();
    expect(mockMutation).toHaveBeenCalledTimes(2);
    expect(mockMutation.mock.calls[1]?.[1]).toEqual(mockMutation.mock.calls[0]?.[1]);
  });

  it('notes whom the office may have before a send goes out, so an app killed right then still knows', async () => {
    mockMutation.mockImplementation(async () => {
      expect((await storedRows())[0]?.office).toEqual({ held: [], maybe: ['t_1'] });
      return new Promise(() => undefined);
    });
    await renderApp();
    await screen.findByText('items:none');
    await act(async () => handles.sync?.enqueue(stop(['t_1'], 10)));
    await waitFor(() => expect(mockMutation).toHaveBeenCalledTimes(1));
    await act(async () => handles.sync?.enqueue(stop([], 11)));
    expect((await storedRows())[0]?.office).toEqual({ held: [], maybe: ['t_1'] });
  });

  it('keeps a network failure queued for a later retry', async () => {
    mockMutation.mockRejectedValueOnce(new TypeError('Network request failed'));
    await renderApp();
    await screen.findByText('items:none');
    await act(async () => handles.sync?.enqueue(stop(['t_1'], 10)));
    await waitFor(async () => expect((await storedRows())[0]).toMatchObject({ attempts: 1 }));
    expect(screen.getByText('items:pending')).toBeOnTheScreen();
  });

  it('stops sending a refused push when the tour manager discards it, and keeps it gone after a restart', async () => {
    mockMutation.mockRejectedValue(new ConvexError('FORBIDDEN'));
    const first = await renderApp();
    await screen.findByText('items:none');
    await act(async () => handles.sync?.enqueue(stop(['t_1'], 10)));
    expect(await screen.findByText('items:needsAttention')).toBeOnTheScreen();
    const key = handles.sync?.items[0]?.key ?? '';
    await act(async () => handles.sync?.discard([key]));
    expect(await screen.findByText('items:none')).toBeOnTheScreen();
    await first.unmount();

    await renderApp();
    expect(await screen.findByText('items:none')).toBeOnTheScreen();
    expect(mockMutation).toHaveBeenCalledTimes(1);
  });

  it('sends a push an earlier version queued, after reading its old flags', async () => {
    const [item] = enqueuePush([], stop(['t_1'], 10), 'staff_1', 0);
    if (!item) throw new Error('no item');
    // As earlier versions saved it: the state spread over side-by-side flags.
    await mockStore.setJSON(fieldOutboxKey, [{ ...item, ignoredTravellerIds: 0, newerOnServer: false, landed: undefined }]);
    await renderApp();
    expect(await screen.findByText('items:synced')).toBeOnTheScreen();
    expect(mockMutation.mock.calls[0]?.[1]).toEqual(item.args);
    // Moved to its own row, in the current shape, and the old array is gone.
    expect((await storedRows())[0]).not.toHaveProperty('newerOnServer');
    expect(await mockStore.getJSON(fieldOutboxKey)).toBeNull();
  });

  it('sends a change made while the earlier state was in flight as soon as that push lands', async () => {
    let land: () => void = () => undefined;
    const firstPush = new Promise<void>((resolve) => {
      land = resolve;
    });
    mockMutation.mockImplementationOnce(async () => {
      await firstPush;
      return { applied: true, id: 'srv_1', ignoredTravellerIds: 0 };
    });
    await renderApp();
    await screen.findByText('items:none');
    await act(async () => handles.sync?.enqueue(stop(['t_1'], 10)));
    await waitFor(() => expect(mockMutation).toHaveBeenCalledTimes(1));

    // The tour manager marks another traveller while the first push is on its way.
    await act(async () => handles.sync?.enqueue(stop(['t_1', 't_2'], 11)));
    expect(mockMutation).toHaveBeenCalledTimes(1);
    await act(async () => land());

    // No waiting for the 30-second timer: the newer state goes straight after.
    expect(await screen.findByText('items:synced')).toBeOnTheScreen();
    expect(mockMutation).toHaveBeenCalledTimes(2);
    expect(mockMutation.mock.calls[1]?.[1]).toEqual(stop(['t_1', 't_2'], 11).args);
  });

  it("neither shows nor sends another staff member's queued pushes", async () => {
    await mockStore.setJSON(fieldOutboxKey, enqueuePush([], stop(['t_9'], 10), 'staff_2', 0));
    await renderApp();
    expect(await screen.findByText('items:none')).toBeOnTheScreen();
    await act(async () => handles.sync?.enqueue(stop(['t_1'], 12)));
    expect(await screen.findByText('items:synced')).toBeOnTheScreen();
    expect(mockMutation).toHaveBeenCalledTimes(1);
    expect(mockMutation.mock.calls[0]?.[1]).toMatchObject({ presentTravellerIds: ['t_1'] });
  });

  it("writes only the changed stop's row, not the whole queue", async () => {
    mockSession.online = false;
    await renderApp();
    await screen.findByText('items:none');
    const lunch = (present: string[], at: number): FieldPush => {
      const push = stop(present, at);
      return { ...push, args: { ...push.args, clientStopId: 'stop-2', label: 'Lunch' } } as FieldPush;
    };
    await act(async () => handles.sync?.enqueue(stop(['t_1'], 10)));
    await act(async () => handles.sync?.enqueue(lunch(['t_1'], 11)));
    const writes = jest.spyOn(mockStore, 'setJSON');
    await act(async () => handles.sync?.enqueue(lunch(['t_1', 't_2'], 12)));
    expect(writes.mock.calls.map(([name]) => name)).toEqual([fieldItemKey({ key: syncKey(lunch([], 0)), staffId: 'staff_1' })]);
    expect(await storedRows()).toHaveLength(2);
  });
});
