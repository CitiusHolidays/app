import { type OfficeAnnouncement, staffApi } from '@citius/backend';
import { createMemoryStore, type KeyValueStore, type LiveStore } from '@citius/data';
import { act, screen, waitFor, within } from '@testing-library/react-native';
import { getFunctionName } from 'convex/server';
import { useEffect } from 'react';

import Inbox from '@/app/(app)/inbox';
import { batches, commandCenter, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { STALE_PACK_PROBLEM } from '@/features/trip-pack/pack-status';
import { buildTripPack } from '@/features/trip-pack/trip-pack';
import { TripsProvider, useTrips } from '@/features/trips/trips-context';
import { AppStoreProvider, useAppStore } from '@/lib/app-store';
import { ToastProvider } from '@/lib/toast';
import { renderWithTheme } from '@/test/render';
import { normalPhone, pillBeside } from '@/test/title-pill';

/** The Inbox over the app's real trips and store: only the server, the phone's disk and the clock are stand-ins. */

const DURING_TRIP = Date.parse('2026-11-07T06:00:00.000Z');
const TRIP = commandCenter.jobCard;
const message = (id: string): OfficeAnnouncement => ({ authorName: 'Ops Person', body: `Words of ${id}.`, groupCode: null, id, recipientCount: 2, sharedAt: DURING_TRIP });

let mockStore: KeyValueStore;
let mockOnline = true;
let mockFocused = true;
/** Every read the app makes of the server, one-off (`query`) or live (`useQuery`, `useQueries`). */
const mockReads: string[] = [];
let mockCenter: () => unknown = () => commandCenter;
let mockListComplete = true;
let mockTrips = [TRIP];
/** Work on this phone the office does not have yet. */
let mockWaiting: object[] = [];

const page = (rows: unknown[], isDone = true) => ({ continueCursor: 'next', isDone, page: rows });
const mockName = (ref: unknown) => getFunctionName(ref as Parameters<typeof getFunctionName>[0]);
async function mockAnswer(ref: unknown) {
  const name = mockName(ref);
  mockReads.push(name);
  if (name === 'crm/jobCards:listMyAssignedPage') return page(mockTrips, mockListComplete);
  if (name === 'crm/jobCards:getCommandCenter') return mockCenter();
  if (name === 'crm/jobCards:listTravelBatches') return page(batches);
  if (name === 'crm/travellers:listPage') return page(travellers);
  return page(tourManagers);
}
const mockConvex = { query: mockAnswer };
/** One list for the app's life, as a live query's unchanged answer is. */
const mockNotifications: unknown[] = [];

jest.mock('convex/react', () => ({
  useConvex: () => mockConvex,
  useQueries: (queries: Record<string, { query: unknown }>) => {
    mockReads.push(...Object.values(queries).map(({ query }) => `live ${mockName(query)}`));
    return {};
  },
  useQuery: (ref: unknown, args: unknown) => {
    if (args !== 'skip') mockReads.push(`live ${mockName(ref)}`);
    return args === 'skip' ? undefined : mockNotifications;
  },
}));
jest.mock('expo-router', () => {
  const react = jest.requireActual<typeof import('react')>('react');
  return {
    router: { push: () => undefined },
    useFocusEffect: (run: () => void) => react.useEffect(() => (mockFocused ? run() : undefined), [run]),
    useIsFocused: () => mockFocused,
  };
});
jest.mock('@/features/field-sync/field-sync-context', () => ({ useFieldSync: () => ({ items: mockWaiting }) }));
jest.mock('@/features/expenses/outbox-context', () => ({ useOutbox: () => ({ items: [] }) }));
jest.mock('@/lib/storage/device-store', () => ({ openDeviceStore: async () => mockStore }));
jest.mock('@/features/gate/session', () => ({
  useStaffSession: () => ({ gate: { kind: 'staff', offline: !mockOnline, staff: { name: 'T', roles: ['Tour Manager'], staffId: 'staff_1' } }, online: mockOnline }),
}));

let clock: jest.SpyInstance;
let app: { live: LiveStore; trips: ReturnType<typeof useTrips> } | null = null;
function Probe() {
  const trips = useTrips();
  const { live } = useAppStore();
  useEffect(() => {
    app = { live, trips };
  });
  return null;
}

const open = (inbox = true) =>
  renderWithTheme(
    <AppStoreProvider fallback={null}>
      <TripsProvider>
        <ToastProvider>
          <Probe />
          {inbox ? <Inbox /> : null}
        </ToastProvider>
      </TripsProvider>
    </AppStoreProvider>
  );
const settled = (kind: string) => waitFor(() => expect(app?.trips.packStatus.kind).toBe(kind));
const saved = (messages: OfficeAnnouncement[] | undefined, savedAt = DURING_TRIP) =>
  buildTripPack({ batches, commandCenter: { ...commandCenter, officeAnnouncements: messages }, complete: true, savedAt, tourManagers, travellers });
/** Everything on the phone's disk, as text. */
const disk = async () => JSON.stringify(await Promise.all((await mockStore.keys('')).map(async (key) => [key, await mockStore.getJSON(key)])));
const refused = () => {
  throw Object.assign(new Error('refused'), { data: 'APP_PILOT_OFF' });
};

beforeEach(() => {
  clock = jest.spyOn(Date, 'now').mockReturnValue(DURING_TRIP);
  mockStore = createMemoryStore();
  mockOnline = true;
  mockFocused = true;
  mockReads.length = 0;
  mockCenter = () => ({ ...commandCenter, officeAnnouncements: [message('a')] });
  mockListComplete = true;
  mockTrips = [TRIP];
  mockWaiting = [];
  app = null;
});
// The clock alone: restoring every mock would undo the ones the list and the store need.
afterEach(() => clock.mockRestore());

describe('the office messages in the saved trip', () => {
  it.each([true, false])('asks the server for nothing new when the Inbox mounts (focused: %s)', async (focused) => {
    mockFocused = focused;
    await open(false);
    await settled('ready');
    const without = [...mockReads].sort();
    await screen.unmount();

    mockStore = createMemoryStore();
    mockReads.length = 0;
    await open();
    await settled('ready');
    expect(await screen.findByText('Words of a.')).toBeOnTheScreen();
    const notifications = `live ${mockName(staffApi.listNotifications.ref)}`;
    expect(mockReads.filter((name) => name !== notifications).sort()).toEqual(without);
  });

  it('shows them offline from the saved trip', async () => {
    mockOnline = false;
    await mockStore.setJSON('trips:list', { complete: true, savedAt: 1, scope: 'assigned', trips: [TRIP] });
    await mockStore.setJSON(`pack:${TRIP.id}`, saved([message('a')]));
    await open();
    expect(await screen.findByText('Words of a.')).toBeOnTheScreen();
    expect(mockReads).toEqual([]);
  });

  it.each([true, false])('hides and deletes them when the office stops the app for the trip (whole list read: %s)', async (complete) => {
    mockListComplete = complete;
    await mockStore.setJSON('trips:list', { complete, savedAt: 1, scope: 'assigned', trips: [TRIP] });
    await mockStore.setJSON(`pack:${TRIP.id}`, saved([message('a')]));
    await open();
    expect(await screen.findByText('Words of a.')).toBeOnTheScreen();
    mockCenter = refused;
    await act(async () => app?.trips.refreshPack());
    await settled('off');
    expect(screen.queryByText('Words of a.')).not.toBeOnTheScreen();
    expect(screen.queryByText('From the office')).not.toBeOnTheScreen();
    await waitFor(async () => expect(await disk()).not.toContain('Words of a.'));
  });

  it('deletes another trip’s messages only once the whole list is read without it', async () => {
    const other = { ...saved([message('other')]), jobCardId: 'jc_other' };
    await mockStore.setJSON('pack:jc_other', other);
    mockListComplete = false;
    await open();
    await settled('ready');
    expect(await disk()).toContain('Words of other.');
    mockListComplete = true;
    await act(async () => app?.trips.refreshTrips());
    expect(await disk()).not.toContain('Words of other.');
    expect(await disk()).toContain('Words of a.');
  });

  it('never shows one trip’s messages under another while the second loads', async () => {
    mockTrips = [TRIP, { ...TRIP, id: 'jc_2' }];
    await open();
    expect(await screen.findByText('Words of a.')).toBeOnTheScreen();
    const second = app!.trips.trips.find((trip) => trip.id !== app!.trips.selected?.id)!;
    mockCenter = () => new Promise(() => undefined);
    await act(async () => app?.trips.selectTrip(second.id));
    await settled('fetching');
    expect(screen.queryByText('Words of a.')).not.toBeOnTheScreen();
  });

  it('keeps the messages and says so when a pull fails', async () => {
    await open();
    expect(await screen.findByText('Words of a.')).toBeOnTheScreen();
    expect(screen.queryByText(STALE_PACK_PROBLEM)).not.toBeOnTheScreen();
    mockCenter = () => {
      throw new Error('timeout');
    };
    await act(async () => {
      const [scroll] = screen.root!.queryAll((node) => Boolean(node.props.refreshControl));
      (scroll!.props.refreshControl as { props: { onRefresh: () => void } }).props.onRefresh();
    });
    await settled('stale');
    expect(screen.getByText('Words of a.')).toBeOnTheScreen();
    expect(screen.getByText(STALE_PACK_PROBLEM)).toBeOnTheScreen();
  });

  it('leaves nothing on the phone after sign-out', async () => {
    await open();
    expect(await screen.findByText('Words of a.')).toBeOnTheScreen();
    expect(await disk()).toContain('Words of a.');
    await act(async () => app?.live.wipe());
    expect(await disk()).not.toContain('Words of a.');
  });
});

describe('the pill beside the Inbox’s title', () => {
  const pill = () => within(screen.getByTestId('hero-fresh'));
  const savedOnPhone = async () => {
    await mockStore.setJSON('trips:list', { complete: true, savedAt: 1, scope: 'assigned', trips: [TRIP] });
    await mockStore.setJSON(`pack:${TRIP.id}`, saved([message('a')]));
  };

  it('says when the trip was last synced, once', async () => {
    await open();
    await settled('ready');
    expect(pill().getByText(/^Synced \d{2}:\d{2}$/)).toBeOnTheScreen();
    expect(screen.queryByText(/^Saved, updated/)).not.toBeOnTheScreen();
  });

  it('says the phone is offline, and how much waits to be sent', async () => {
    mockOnline = false;
    await savedOnPhone();
    const view = await open();
    await settled('ready');
    expect(pill().getByText('Offline')).toBeOnTheScreen();
    await view.unmount();
    mockWaiting = [{ args: { jobCardId: TRIP.id }, kind: 'headcountStop', status: 'pending' }];
    await open();
    await settled('ready');
    expect(pill().getByText('Offline · 1 waiting')).toBeOnTheScreen();
    expect(screen.queryByText(/^Synced /)).not.toBeOnTheScreen();
  });

  it.each([360, 402])('stands just above the title’s baseline, as approved, %d wide', async (width) => {
    const reset = await normalPhone(width);
    try {
      for (const online of [true, false]) {
        mockOnline = online;
        mockWaiting = online ? [] : [{ args: { jobCardId: TRIP.id }, kind: 'headcountStop', status: 'pending' }];
        await savedOnPhone();
        const view = await open();
        await settled('ready');
        const { beside, foot, words } = await pillBeside('Inbox', pill().getByText(online ? /^Synced / : 'Offline · 1 waiting').props.children as string, width);
        // As approved: beside the title, its foot 2 above the title's baseline and its words 12.3.
        expect(beside).toBe(true);
        expect(foot).toBeCloseTo(2, 0);
        expect(words).toBeCloseTo(12.3, 0);
        await view.unmount();
      }
    } finally {
      await reset();
    }
  });

  it('does not say "Synced" after a refresh failed', async () => {
    await open();
    await settled('ready');
    mockCenter = () => {
      throw new Error('timeout');
    };
    await act(async () => app?.trips.refreshPack());
    await settled('stale');
    expect(screen.queryByText(/^Synced /)).not.toBeOnTheScreen();
    expect(screen.getByText(STALE_PACK_PROBLEM)).toBeOnTheScreen();
  });
});
