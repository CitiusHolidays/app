import { type NotificationRow, type OfficeAnnouncement, staffApi } from '@citius/backend';
import { createMemoryStore, type KeyValueStore, type LiveStore } from '@citius/data';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { getFunctionName } from 'convex/server';
import { type ReactElement, useEffect } from 'react';
import { StyleSheet } from 'react-native';

import Inbox from '@/app/(app)/inbox';
import OfficeMessages from '@/app/office-message';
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
/** A connection, but the office has not confirmed the tour manager yet: the pill keeps quiet. */
let mockUnconfirmed = false;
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
const NO_NOTIFICATIONS: NotificationRow[] = [];
/** The server's live answer; undefined while it is on its way. */
let mockNotifications: NotificationRow[] | undefined = NO_NOTIFICATIONS;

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
  useStaffSession: () => ({ gate: { kind: 'staff', offline: !mockOnline || mockUnconfirmed, staff: { name: 'T', roles: ['Tour Manager'], staffId: 'staff_1' } }, online: mockOnline }),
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

const open = (page: ReactElement | null = <Inbox />) =>
  renderWithTheme(
    <AppStoreProvider fallback={null}>
      <TripsProvider>
        <ToastProvider>
          <Probe />
          {page}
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
  mockUnconfirmed = false;
  mockFocused = true;
  mockReads.length = 0;
  mockCenter = () => ({ ...commandCenter, officeAnnouncements: [message('a')] });
  mockListComplete = true;
  mockTrips = [TRIP];
  mockWaiting = [];
  mockNotifications = NO_NOTIFICATIONS;
  app = null;
});
// The clock alone: restoring every mock would undo the ones the list and the store need.
afterEach(() => clock.mockRestore());

describe('the office messages in the saved trip', () => {
  it.each([true, false])('asks the server for nothing new when the Inbox mounts (focused: %s)', async (focused) => {
    mockFocused = focused;
    await open(null);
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

  /** Every "Offline" on the page, as drawn and as read aloud. */
  const saidOffline = () => {
    const drawn = screen.queryAllByText(/offline/i).map((text) => text.props.children as string);
    const aloud = screen.root!.queryAll(({ props }) => /offline/i.test(String(props.accessibilityLabel ?? ''))).map(({ props }) => props.accessibilityLabel as string);
    return [...drawn, ...aloud];
  };
  const WAITING = [{ args: { jobCardId: TRIP.id }, kind: 'headcountStop', status: 'pending' }];
  it.each([
    ['nothing saved', false, [], 'Offline'],
    ['a saved trip', true, [], 'Offline'],
    ['work waiting to be sent', true, WAITING, 'Offline · 1 waiting'],
  ])('is the one place that says "Offline", with %s', async (_name, isSaved, waiting, says) => {
    mockOnline = false;
    mockWaiting = waiting;
    if (isSaved) await savedOnPhone();
    await open();
    if (isSaved) await settled('ready');
    expect(await screen.findByText('Showing what is saved on this phone.')).toBeOnTheScreen();
    expect(pill().getByText(says)).toBeOnTheScreen();
    expect(saidOffline()).toEqual([says]);
  });

  it('leaves the word to the notice while the office has not confirmed the phone, when the pill says nothing', async () => {
    mockUnconfirmed = true;
    await savedOnPhone();
    await open();
    await settled('ready');
    expect(saidOffline()).toEqual(['Offline. Showing what is saved on this phone.']);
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

/** FlashList's own stand-in under Jest, which says that every row is 100 tall. */
const { measureItemLayout } = jest.requireMock<{ measureItemLayout: jest.Mock }>('@shopify/flash-list/dist/recyclerview/utils/measureLayout');
const everyRow = measureItemLayout.getMockImplementation()!;

describe.each([
  ['0 tall, as on the phone', 0],
  ['as tall as any other', 100],
])('where the page stands as its parts arrive, a row that draws nothing %s', (_tall, nothing) => {
  beforeEach(() => {
    measureItemLayout.mockImplementation((view: { props: { children: unknown[] } }) => ({ ...everyRow(), height: view.props.children.some(Boolean) ? 100 : nothing }));
  });
  afterEach(() => {
    measureItemLayout.mockImplementation(everyRow);
  });

  const rows = (count: number, readAt: string | null = null): NotificationRow[] =>
    Array.from({ length: count }, (_, index) => ({ body: 'Words', createdAt: '2026-11-06T02:00:00.000Z', entityId: 'jc_1', entityType: 'jobCard', id: `note_${readAt ? 'read' : 'new'}_${index}`, readAt, title: `Note ${index}` }));
  /**
   * How far the list has moved the page by itself. FlashList does so by moving a view of no height that
   * the phone's scroll view holds on to (`ScrollAnchor`), from 1,000,000.
   */
  const moved = () => {
    const anchors = screen.root!.queryAll(({ props }) => {
      const { height, position, top } = (StyleSheet.flatten(props.style as never) ?? {}) as { height?: number; position?: string; top?: number };
      return height === 0 && position === 'absolute' && Number(top) > 900_000;
    });
    expect(anchors.length).toBeGreaterThan(0);
    return (StyleSheet.flatten(anchors[0]!.props.style as never) as { top: number }).top - 1_000_000;
  };
  const settle = () => act(async () => new Promise((done) => setTimeout(done, 150)));
  /** The office's answer about the trip, held back until it is let go. */
  function hold(...messages: string[]) {
    let letGo = () => undefined as void;
    const waiting = new Promise<void>((done) => {
      letGo = done;
    });
    mockCenter = async () => {
      await waiting;
      return { ...commandCenter, officeAnnouncements: messages.map(message) };
    };
    return () => act(async () => letGo());
  }

  const ORDERS: [name: string, savedRows: NotificationRow[] | null, liveRows: NotificationRow[] | undefined][] = [
    ['live rows, then the messages', null, rows(12)],
    ['"all caught up", then the messages', null, rows(12, 'read')],
    ['saved rows, then the messages, with no live answer', rows(12), undefined],
    ['saved rows, other live rows, then the messages', rows(3), rows(12)],
  ];
  it.each(ORDERS)('opens the Inbox at the top: %s', async (_name, savedRows, liveRows) => {
    if (savedRows) await mockStore.setJSON('inbox:list', { rows: savedRows, savedAt: 1 });
    mockNotifications = liveRows;
    const arrive = hold('a', 'b');
    await open();
    expect((await screen.findAllByLabelText(/Note 0\./)).length).toBeGreaterThan(0);
    await settle();
    expect(screen.queryByText('Words of a.')).toBeNull();
    await arrive();
    expect(await screen.findByText('Words of a.')).toBeOnTheScreen();
    await settle();
    expect(moved()).toBe(0);
  });

  it('opens the Inbox at the top: the messages, then the rows', async () => {
    mockNotifications = undefined;
    await mockStore.setJSON('trips:list', { complete: true, savedAt: 1, scope: 'assigned', trips: [TRIP] });
    await mockStore.setJSON(`pack:${TRIP.id}`, saved([message('a')]));
    await open();
    await settled('ready');
    await settle();
    mockNotifications = rows(12);
    await act(async () => app?.trips.refreshPack());
    expect(await screen.findByLabelText(/Note 0\./)).toBeOnTheScreen();
    await settle();
    expect(moved()).toBe(0);
  });

  const PAGES: [name: string, where: string, page: ReactElement, scrolled: boolean][] = [
    ['the Inbox', 'scrolled', <Inbox key="i" />, true],
    ['the Inbox', 'at the top', <Inbox key="i" />, false],
    ['See all', 'scrolled', <OfficeMessages key="l" />, true],
    ['See all', 'at the top', <OfficeMessages key="l" />, false],
  ];
  it.each(PAGES)('keeps the place in %s of someone who has scrolled down when a message arrives, and shows it at the top (%s)', async (name, _where, page, scrolled) => {
    mockNotifications = rows(30);
    const messages = Array.from({ length: 30 }, (_, index) => message(`m${index}`));
    mockCenter = () => ({ ...commandCenter, officeAnnouncements: messages });
    await open(page);
    expect(await screen.findByText('Words of m0.')).toBeOnTheScreen();
    await settle();
    const [scroll] = screen.root!.queryAll((node) => Boolean(node.props.refreshControl));
    if (scrolled) await fireEvent.scroll(scroll!, { nativeEvent: { contentOffset: { x: 0, y: 1000 }, contentSize: { height: 3300, width: 400 }, layoutMeasurement: { height: 900, width: 400 } } });
    await settle();
    const before = moved();
    mockCenter = () => ({ ...commandCenter, officeAnnouncements: [message('new'), ...messages] });
    await act(async () => app?.trips.refreshPack());
    await settle();
    // One more message is one more row, 100 tall. The Inbox shows only the newest, so nothing above the reader grows.
    expect(moved() - before).toBe(scrolled && name === 'See all' ? 100 : 0);
    if (!scrolled) expect(screen.getByText('Words of new.')).toBeOnTheScreen();
  });

  it('keeps the place in the Inbox of someone who has scrolled down when its second message arrives', async () => {
    mockNotifications = rows(30);
    await open();
    expect(await screen.findByText('Words of a.')).toBeOnTheScreen();
    await settle();
    const [scroll] = screen.root!.queryAll((node) => Boolean(node.props.refreshControl));
    await fireEvent.scroll(scroll!, { nativeEvent: { contentOffset: { x: 0, y: 1000 }, contentSize: { height: 3300, width: 400 }, layoutMeasurement: { height: 900, width: 400 } } });
    await settle();
    mockCenter = () => ({ ...commandCenter, officeAnnouncements: [message('b'), message('a')] });
    await act(async () => app?.trips.refreshPack());
    await settle();
    expect(moved()).toBe(100);
  });
});

describe('the card of messages in See all', () => {
  const corners = (words: string) => {
    let view = screen.getByText(words).parent;
    const styleOf = () => (StyleSheet.flatten(view?.props.style as never) ?? {}) as { borderBottomLeftRadius?: number; borderTopLeftRadius?: number };
    while (view && styleOf().borderTopLeftRadius === undefined) view = view.parent;
    return [styleOf().borderTopLeftRadius! > 0, styleOf().borderBottomLeftRadius! > 0];
  };

  it.each([
    [['a'], [[true, true]]],
    [['a', 'b', 'c'], [[true, false], [false, false], [false, true]]],
  ])('is round at the first message’s top and the last one’s foot alone: %j', async (ids, round) => {
    mockCenter = () => ({ ...commandCenter, officeAnnouncements: ids.map(message) });
    await open(<OfficeMessages />);
    await screen.findByText('Words of a.');
    expect(ids.map((id) => corners(`Words of ${id}.`))).toEqual(round);
  });

  it('has no row, and so no gap, when there are none', async () => {
    mockCenter = () => ({ ...commandCenter, officeAnnouncements: [] });
    measureItemLayout.mockClear();
    await open(<OfficeMessages />);
    expect(await screen.findByText('No messages from the office on this phone.')).toBeOnTheScreen();
    expect(measureItemLayout).not.toHaveBeenCalled();
  });
});
