import type { KeyValueStore } from '@citius/data';
import type { AppTheme } from '@citius/ui';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { AccessibilityInfo, Alert, AppState, Dimensions, Linking, StyleSheet } from 'react-native';

import Headcount from '@/app/headcount';
import { SeatMark } from '@/components/shapes';
import { refusedWith, syncedAt } from '@/features/field-sync/fixtures';
import { REAL, setFakes } from '@/features/specimens/fakes';
import type { FieldPush, SyncItem } from '@/features/field-sync/queue';
import { enqueuePush, syncKey } from '@/features/field-sync/queue';
import { batches, commandCenter, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { buildTripPack, type TripPack } from '@/features/trip-pack/trip-pack';
import { AppStoreProvider, useAppStore } from '@/lib/app-store';
import type { ToastExtra } from '@/lib/toast-model';
import { darkTheme, faintWords, lightColoursDrawn, renderWithTheme, withTheme } from '@/test/render';

import { tapped } from './fixtures';
import { headcountKey, headcountMarkKey, localDay, startHeadcount } from './headcount';
import { AIM_MS, DONE_WAIT_MS, FOLD_WAIT_MS } from './marked-fold';

// Every traveller row draws one seat, so its calls count the rows that rendered.
jest.mock('@/components/shapes', () => {
  const actual = jest.requireActual('@/components/shapes');
  return { ...actual, SeatMark: jest.fn(actual.SeatMark) };
});

const mockRouter = { back: jest.fn(), canGoBack: () => true, replace: jest.fn() };
let mockParams: { batch?: string } = {};
jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mockParams,
}));

// The specimen takes are a dev setting kept on the phone; here, in memory only.
jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: { getItemSync: () => null, setItemSync: () => undefined } }));

let mockStore: KeyValueStore;
jest.mock('@/lib/storage/device-store', () => ({ openDeviceStore: async () => mockStore }));

const fullPack = buildTripPack({ batches, commandCenter, complete: true, savedAt: Date.now(), tourManagers, travellers });
const mockRefresh = jest.fn(async () => undefined);
const mockTrips: { off: boolean; pack: TripPack; trips: string[] | null; tripsComplete: boolean } = { off: false, pack: fullPack, trips: null, tripsComplete: true };
jest.mock('@/features/trips/trips-context', () => ({
  useTrips: () => ({
    canRefresh: true,
    pack: mockTrips.off ? null : mockTrips.pack,
    packStatus: mockTrips.off ? { kind: 'off' } : { kind: 'ready', pack: mockTrips.pack },
    refreshPack: mockRefresh,
    selected: { id: mockTrips.pack.jobCardId },
    trips: (mockTrips.trips ?? [mockTrips.pack.jobCardId]).map((id) => ({ id })),
    tripsComplete: mockTrips.tripsComplete,
  }),
}));
const mockSync = { discard: jest.fn(), enqueue: jest.fn(), items: [] as SyncItem[], retry: jest.fn() };
jest.mock('@/features/field-sync/field-sync-context', () => ({ useFieldSync: () => mockSync }));
// The status island and orb read the connection and the expense outbox.
jest.mock('@/features/gate/session', () => ({ useStaffSession: () => ({ gate: { kind: 'staff', offline: false }, online: true }) }));
jest.mock('@/features/expenses/outbox-context', () => ({ useOutbox: () => ({ items: [] }) }));

// Toasts are checked by what the screen asks for, not drawn. Like the real layer, a newer toast
// sends the one showing off, and a toast that leaves unused runs its `onExpire`, once.
const mockToast = jest.fn();
const mockShown: { extra: ToastExtra; gone: boolean }[] = [];
function mockLeave(shown: { extra: ToastExtra; gone: boolean }, acted = false) {
  if (shown.gone) return;
  shown.gone = true;
  if (!acted) shown.extra.onExpire?.();
}
function mockShow(text: string, tone?: string, extra: ToastExtra = {}) {
  mockToast(text, tone, extra);
  for (const shown of mockShown) mockLeave(shown);
  const shown = { extra, gone: false };
  mockShown.push(shown);
  return () => mockLeave(shown);
}
jest.mock('@/lib/toast', () => ({ ...jest.requireActual('@/lib/toast'), useToast: () => mockShow }));

const lastPush = () => mockSync.enqueue.mock.calls.at(-1)?.[0] as FieldPush;

async function renderHeadcount(theme?: AppTheme) {
  return renderWithTheme(
    <AppStoreProvider fallback={null}>
      <Headcount />
    </AppStoreProvider>,
    theme
  );
}

/** The toast the screen asked for last, while it is still showing. */
const showing = () => {
  const last = mockShown.at(-1);
  return last && !last.gone ? last : null;
};

/** The last toast leaves without Undo: its time ran out, so what it offered to undo happens. */
async function toastExpires() {
  const shown = showing();
  if (!shown) throw new Error('no toast showing');
  await act(async () => mockLeave(shown));
}

/** The line about the office's copy: what it says, and the height it keeps for it. */
const slot = () => {
  const line = screen.getByTestId('sync-slot', { includeHiddenElements: true });
  return { height: StyleSheet.flatten(line.props.style).height as number };
};
const here = (answer: string) => screen.getByLabelText(new RegExp(`${answer}`), { exact: false });
const person = (name: string) => screen.getByRole('checkbox', { name });
const names = () => screen.queryAllByRole('checkbox').map((row) => row.props.accessibilityLabel as string);
const undo = () => fireEvent.press(screen.getByRole('button', { name: 'Undo' }));

/** Opens the stops from the stop's name and asks for a new one. */
async function askForStop(name: string) {
  await fireEvent.press(screen.getByRole('button', { name: /^(Start of day|Temple|Lunch|Stop)/ }));
  await fireEvent.changeText(screen.getByLabelText('Name of the new stop'), name);
  await fireEvent.press(screen.getByRole('button', { name: 'Start new stop' }));
}

/** Turns the clock by hand for `run`. */
async function byHand(run: (wait: (ms: number) => Promise<void>) => Promise<void>) {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  try {
    await run((ms) => act(async () => jest.advanceTimersByTime(ms)));
  } finally {
    jest.useRealTimers();
  }
}
/** The rows have gone, and a tap is no longer aimed at where they were. */
const SETTLED = AIM_MS + 100;
const FOLDED = FOLD_WAIT_MS + SETTLED;

/** A touch event on the row that holds `on`, or on the screen beside the rows, as the phone reports it. */
async function touch(kind: 'touchEnd' | 'touchStart', on: ReturnType<typeof person> | null, finger: number, down: number[]) {
  // The test library stops a touch at the gesture view round a row, and at the first that hears it; a
  // phone lets it bubble to the screen.
  const event = { nativeEvent: { changedTouches: [{ identifier: finger }], touches: down.map((identifier) => ({ identifier })) } };
  const hears = kind === 'touchStart' ? 'onTouchStart' : 'onTouchEnd';
  for (let node = on ?? screen.getByTestId('count-bar').parent; node; node = node.parent) if (node.props[hears]) await fireEvent(node, kind, event);
}

/** A finger on a name for `ms`: down, then the press as it lifts, then up. */
async function finger(name: string, wait: (ms: number) => Promise<void>, ms = 80) {
  const row = person(name);
  await touch('touchStart', row, 0, [0]);
  await wait(ms);
  await fireEvent.press(row);
  await touch('touchEnd', row, 0, []);
}

/** The queue as the real one fills: each change of the stop waits to sync. */
function queueAsTheAppDoes() {
  mockSync.enqueue.mockImplementation((push: FieldPush) => {
    mockSync.items = enqueuePush(mockSync.items, push, 'staff_1', Date.now());
  });
}

describe('headcount screen', () => {
  let announce: jest.SpyInstance;
  let alert: jest.SpyInstance;
  const asked = Dimensions.get('window');
  const phone = (window: Partial<typeof asked> = {}) => Dimensions.set({ window: { ...asked, fontScale: 1, height: 874, width: 402, ...window } });
  beforeEach(() => {
    phone();
    mockStore = jest.requireActual('@citius/data').createMemoryStore();
    Object.assign(mockTrips, { off: false, pack: fullPack, trips: null, tripsComplete: true });
    mockParams = {};
    mockRefresh.mockClear();
    mockRouter.back.mockClear();
    mockSync.discard.mockReset();
    mockSync.enqueue.mockReset();
    mockSync.retry.mockReset();
    mockSync.items = [];
    mockShown.length = 0;
    mockToast.mockReset();
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });
  afterEach(() => {
    announce.mockRestore();
    alert.mockRestore();
    Dimensions.set({ window: asked });
  });

  it('counts travellers as they are tapped, coach by coach, and announces the count on iOS', async () => {
    await renderHeadcount();
    expect(await screen.findByLabelText('Bus 1, 0 of 2 here')).toBeOnTheScreen();
    expect(here('0 of 3 here. 3 to mark')).toBeOnTheScreen();
    await fireEvent.press(person('Asha Example'));
    expect(await screen.findByLabelText('Bus 1, 1 of 2 here')).toBeOnTheScreen();
    expect(here('Asha Example is here. 1 of 3 here, 2 to mark')).toBeOnTheScreen();
    expect(person('Asha Example')).toBeChecked();
    expect(announce).toHaveBeenCalledWith('1 of 3 here');

    await fireEvent.press(screen.getByRole('radio', { name: 'Bus 2, 1 to mark' }));
    expect(await screen.findByLabelText('Bus 2, 0 of 1 here')).toBeOnTheScreen();
    expect(names()).toEqual(['Bina Example']);
  });

  it('opens on the coach it was asked for, and stays on it when it is done', async () => {
    mockParams = { batch: 'tb_2' };
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Bina Example' }));
    expect(screen.getByRole('radio', { name: 'Bus 2, all here' })).toBeChecked();
    expect(screen.getByLabelText('Bus 2, 1 of 1 here')).toBeOnTheScreen();
  });

  it('shows nothing to tap until today’s record is read, so an early tap cannot overwrite it', async () => {
    const day = localDay(Date.now());
    const saved = tapped(startHeadcount(fullPack.jobCardId, Date.now()), 't_1', Date.now());
    await mockStore.setJSON(headcountKey(fullPack.jobCardId, day), saved);
    // The encrypted store is slow to answer for today's record.
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const read = mockStore.getJSON.bind(mockStore);
    mockStore = { ...mockStore, getJSON: async (key) => (key.startsWith('headcount:') ? gate.then(() => read(key)) : read(key)) } as KeyValueStore;

    await renderHeadcount();
    expect(await screen.findByLabelText("Loading today's headcount")).toBeOnTheScreen();
    expect(screen.queryByRole('checkbox')).not.toBeOnTheScreen();
    expect(screen.queryByText(/to mark|here/)).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /New stop|Start of day|Find a name/ })).not.toBeOnTheScreen();

    await act(async () => release());
    expect(await screen.findByLabelText('Bus 1, 1 of 2 here')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'The other 1 is here' }));
    expect(person('Zed Example')).toBeChecked();
    expect(mockSync.enqueue).not.toHaveBeenCalled();
  });

  it('shows a new stop at once with Undo instead of asking, and starts it only when Undo has gone', async () => {
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Zed Example' }));
    mockSync.enqueue.mockClear();
    await byHand(async (wait) => {
      await askForStop('Temple car park');
      expect(alert).not.toHaveBeenCalled();
      expect(here('New stop started. Start of day: 1 of 3 here')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: /^Temple car park/ })).toBeOnTheScreen();
      expect(screen.getByLabelText('Bus 1, 0 of 2 here')).toBeOnTheScreen();
      expect(screen.getByLabelText('Waiting to sync')).toBeOnTheScreen();
      expect(mockSync.enqueue).not.toHaveBeenCalled();

      // Undo changes nothing, and puts the typed name back.
      await undo();
      expect(screen.getByLabelText('Bus 1, 1 of 2 here')).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: /^Start of day/ }));
      expect(screen.getByLabelText('Name of the new stop').props.value).toBe('Temple car park');
      await wait(6000);
      expect(mockSync.enqueue).not.toHaveBeenCalled();

      await fireEvent.press(screen.getByRole('button', { name: 'Start new stop' }));
      await wait(5000);
      expect(lastPush().args).toMatchObject({ label: 'Temple car park', presentTravellerIds: [] });
      expect(mockSync.enqueue).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeOnTheScreen();
      expect(here('0 of 3 here')).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: /^Temple car park/ }));
      expect(screen.getByLabelText('Name of the new stop').props.value).toBe('');
      expect(screen.getByLabelText('Temple car park, Now · 0 of 3 here')).toBeOnTheScreen();
      expect(screen.getByLabelText(/^Start of day, Started \d{2}:\d{2} · 1 of 3 here$/)).toBeOnTheScreen();
    });
  });

  it('keeps Undo for a new stop with a screen reader, until the next thing is done', async () => {
    jest.mocked(AccessibilityInfo.isScreenReaderEnabled).mockResolvedValue(true);
    await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Zed Example' });
    await byHand(async (wait) => {
      await askForStop('Lunch stop');
      await wait(20_000);
      expect(screen.getByRole('button', { name: 'Undo' })).toBeOnTheScreen();
      expect(mockSync.enqueue).not.toHaveBeenCalled();
    });
  });

  it('starts a waiting stop when the screen is left or the app goes to the background, so none is lost', async () => {
    const listen = jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: () => undefined } as never);
    const view = await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Zed Example' });
    await askForStop('Lunch stop');
    const heard = listen.mock.calls.filter(([event]) => event === 'change').at(-1)?.[1];
    await act(async () => heard?.('background'));
    expect(lastPush().args).toMatchObject({ label: 'Lunch stop' });

    await askForStop('Temple car park');
    await view.unmount();
    expect(lastPush().args).toMatchObject({ label: 'Temple car park' });
    expect(mockSync.enqueue).toHaveBeenCalledTimes(2);
    listen.mockClear();
  });

  describe('when the trip goes away while a new stop waits', () => {
    const other: TripPack = { ...fullPack, jobCardId: 'jc_other' };
    async function waitThen(change: Partial<typeof mockTrips>) {
      const view = await renderHeadcount();
      await screen.findByRole('checkbox', { name: 'Zed Example' });
      const writes = jest.spyOn(mockStore, 'setJSON');
      await askForStop('Temple car park');
      Object.assign(mockTrips, change);
      await act(async () => view.rerender(withTheme(<AppStoreProvider fallback={null}><Headcount /></AppStoreProvider>)));
      await view.unmount();
      return writes.mock.calls.map(([key]) => key);
    }

    it('starts the stop on the trip it was offered for, never on the one now shown', async () => {
      const written = await waitThen({ pack: other, trips: [fullPack.jobCardId, 'jc_other'] });
      expect(mockSync.enqueue.mock.calls.map(([push]) => push.args)).toMatchObject([{ jobCardId: fullPack.jobCardId, label: 'Temple car park' }]);
      expect(written).toEqual([headcountKey(fullPack.jobCardId, localDay(Date.now()))]);
    });

    it.each([
      ['has left this person\u2019s list', { pack: other, trips: ['jc_other'] }],
      ['has the app stopped for it', { off: true }],
    ])('does not start it at all when the trip %s', async (_, change) => {
      expect(await waitThen(change)).toEqual([]);
      expect(mockSync.enqueue).not.toHaveBeenCalled();
    });

    it('still starts it when the list of trips did not fully load', async () => {
      await waitThen({ pack: other, trips: ['jc_other'], tripsComplete: false });
      expect(lastPush().args).toMatchObject({ jobCardId: fullPack.jobCardId, label: 'Temple car park' });
    });
  });

  it.each(['as the screen closes', 'once its 5 s are over'])('writes nothing after access is withdrawn while a new stop waits, %s', async (when) => {
    let live: ReturnType<typeof useAppStore>['live'] | undefined;
    const Store = () => {
      const store = useAppStore();
      useEffect(() => {
        live = store.live;
      });
      return null;
    };
    const view = await renderWithTheme(<AppStoreProvider fallback={null}><Headcount /><Store /></AppStoreProvider>);
    await screen.findByRole('checkbox', { name: 'Zed Example' });
    await byHand(async (wait) => {
      await askForStop('Temple car park');
      await act(async () => live?.wipe());
      const writes = jest.spyOn(mockStore, 'setJSON');
      if (when === 'as the screen closes') await view.unmount();
      else await wait(6000);
      expect(writes).not.toHaveBeenCalled();
      expect(mockSync.enqueue).not.toHaveBeenCalled();
    });
  });

  it('numbers a second unnamed stop asked for inside the 5 s from the start, and says what the first came to', async () => {
    await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Zed Example' });
    await byHand(async (wait) => {
      await askForStop('');
      expect(screen.getByRole('button', { name: /^Stop 2/ })).toBeOnTheScreen();
      await askForStop('');
      expect(screen.getByRole('button', { name: /^Stop 3/ })).toBeOnTheScreen();
      expect(here('New stop started. Stop 2: 0 of 3 here')).toBeOnTheScreen();
      await wait(5000);
      expect(screen.getByRole('button', { name: /^Stop 3/ })).toBeOnTheScreen();
      expect(mockSync.enqueue.mock.calls.map(([push]) => push.args.label)).toEqual(['Stop 2', 'Stop 3']);
    });
  });

  it("starts from the keyboard's Go key too, without reaching for the button", async () => {
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Zed Example' }));
    await fireEvent.press(screen.getByRole('button', { name: /^Start of day/ }));
    const field = screen.getByLabelText('Name of the new stop');
    await fireEvent.changeText(field, 'Lunch stop');
    await fireEvent(field, 'submitEditing');
    expect(here('New stop started')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Lunch stop/ })).toBeOnTheScreen();
  });

  it('starts a waiting stop at the first tap, so the traveller is marked at the new stop', async () => {
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Zed Example' }));
    await askForStop('Temple car park');
    // Within the 5 s, Asha is tapped: the stop starts now, and Undo is about Asha.
    await fireEvent.press(person('Asha Example'));
    expect(here('Asha Example is here. 1 of 3 here')).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(1);
    expect(person('Asha Example')).toBeChecked();
    expect(person('Zed Example')).not.toBeChecked();
    expect(mockSync.enqueue.mock.calls.slice(-2).map(([push]) => push.args)).toMatchObject([
      { label: 'Temple car park', presentTravellerIds: [] },
      { label: 'Temple car park', presentTravellerIds: ['t_2'] },
    ]);
    // The stop it left keeps only its own mark.
    await undo();
    await fireEvent.press(screen.getByRole('button', { name: /^Temple car park/ }));
    expect(screen.getByLabelText(/^Start of day, Started \d{2}:\d{2} · 1 of 3 here$/)).toBeOnTheScreen();
  });

  it.each(['after its 5 s', 'by a mark inside them'])('counts a mark at the new stop alone when that stop is the first thing done in a day, started %s', async (how) => {
    await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Zed Example' });
    // The clock stands still, so the day and its new stop start at the same moment.
    await byHand(async (wait) => {
      await askForStop('Temple car park');
      if (how === 'after its 5 s') await wait(5000);
      await fireEvent.press(person('Zed Example'));
      await fireEvent.press(screen.getByRole('button', { name: /^Temple car park/ }));
      expect(screen.getByLabelText('Temple car park, Now · 1 of 3 here')).toBeOnTheScreen();
      expect(screen.getByLabelText(/^Start of day, Started \d{2}:\d{2} · 0 of 3 here$/)).toBeOnTheScreen();
    });
  });

  it('buzzes once a tap, with success when a coach is full, and says everyone is here in the bar that is always in view', async () => {
    await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Zed Example' });
    const selection = jest.mocked(Haptics.selectionAsync);
    const notification = jest.mocked(Haptics.notificationAsync);
    selection.mockClear();
    notification.mockClear();
    await fireEvent.press(person('Zed Example'));
    expect(selection).toHaveBeenCalledTimes(1);
    expect(notification).not.toHaveBeenCalled();
    await fireEvent.press(person('Asha Example'));
    expect(selection).toHaveBeenCalledTimes(1);
    expect(notification).toHaveBeenCalledTimes(1);
    expect(notification).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Success);
    await fireEvent.press(screen.getByRole('radio', { name: 'Bus 2, 1 to mark' }));
    await fireEvent.press(person('Bina Example'));
    expect(here('Bina Example is here. All 3 here')).toBeOnTheScreen();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('sends each change of the stop to the office, as a count of the whole group', async () => {
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Asha Example' }));
    expect(lastPush()).toMatchObject({ args: { jobCardId: fullPack.jobCardId, label: 'Start of day', presentTravellerIds: ['t_2'] }, kind: 'headcountStop' });
    const firstStop = lastPush().args;

    await fireEvent.press(screen.getByRole('radio', { name: 'Bus 2, 1 to mark' }));
    await fireEvent.press(person('Bina Example'));
    expect(lastPush().args).toMatchObject({ presentTravellerIds: ['t_2', 't_3'] });
    expect(lastPush().args).not.toHaveProperty('travelBatchId');
    expect(syncKey(lastPush())).toBe(syncKey({ args: firstStop, kind: 'headcountStop' } as FieldPush));
  });

  it('leads from a full coach to the next, and from a full trip to a new stop', async () => {
    await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Zed Example' });
    await byHand(async (wait) => {
      for (const name of ['Zed Example', 'Asha Example']) await fireEvent.press(person(name));
      await wait(FOLDED);
      expect(screen.getByText('Everyone on Bus 1 is here')).toBeOnTheScreen();
      expect(screen.getByText('1 still to mark on Bus 2.')).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: 'Mark Bus 2' }));
      await fireEvent.press(person('Bina Example'));
      await wait(FOLDED);
      expect(screen.getByText('Everyone is here')).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: 'New stop' }));
      expect(screen.getByLabelText('Name of the new stop')).toBeOnTheScreen();
    });
  });

  it('keeps marked rows where they are until the wait after the last tap is over, then lets them go together', async () => {
    await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Zed Example' });
    await byHand(async (wait) => {
      const order = names();
      await fireEvent.press(person('Zed Example'));
      await wait(1000);
      await fireEvent.press(person('Asha Example'));
      await wait(DONE_WAIT_MS - 100);
      expect(names()).toEqual(order);
      await wait(100);
      expect(names()).toEqual([]);
      expect(screen.getByTestId('group-done')).toBeOnTheScreen();
    });
  });

  const MOVED = 'The list just moved, so nobody was marked. Tap the name again.';
  /** People with these names, all on one coach. */
  const groupOf = (...called: string[]) => {
    const [someone] = fullPack.roster;
    mockTrips.pack = { ...fullPack, roster: called.map((name) => ({ ...someone!, id: name, name })) };
  };

  it('refuses a tap on a name that had just moved under the finger, in words and a buzz, and takes the next one', async () => {
    groupOf('Ann', 'Ben', 'Cy');
    await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Ann' });
    const buzz = jest.mocked(Haptics.notificationAsync);
    await byHand(async (wait) => {
      await finger('Ann', wait);
      await wait(FOLD_WAIT_MS);
      expect(names()).toEqual(['Ben', 'Cy']);
      mockSync.enqueue.mockClear();
      buzz.mockClear();
      announce.mockClear();
      await finger('Ben', wait);
      expect(person('Ben')).not.toBeChecked();
      expect(mockSync.enqueue).not.toHaveBeenCalled();
      expect(buzz.mock.calls).toEqual([[Haptics.NotificationFeedbackType.Warning]]);
      expect(here(MOVED)).toBeOnTheScreen();
      expect(announce).toHaveBeenCalledWith(MOVED);
      expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeOnTheScreen();
      await wait(SETTLED);
      await finger('Ben', wait);
      expect(person('Ben')).toBeChecked();
      expect(mockSync.enqueue).toHaveBeenCalledTimes(1);
      expect(here('Ben is here')).toBeOnTheScreen();
    });
  });

  it('tells of a refused finger as it lifts when the phone drops its press, but not of one that scrolls', async () => {
    groupOf('Ann', 'Ben', 'Cy');
    await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Ann' });
    const buzz = jest.mocked(Haptics.notificationAsync);
    const frame = jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((run) => Number(setTimeout(() => run(Date.now()), 16)));
    await byHand(async (wait) => {
      await finger('Ann', wait);
      await wait(FOLD_WAIT_MS);
      buzz.mockClear();
      const ben = person('Ben');
      await touch('touchStart', ben, 0, [0]);
      await fireEvent(screen.getByTestId('people-list'), 'scrollBeginDrag');
      await touch('touchEnd', ben, 0, []);
      expect(buzz).not.toHaveBeenCalled();
      // Counted from when the rows were drawn, a few frames after they were asked to leave.
      await wait(AIM_MS + 10);
      await touch('touchStart', ben, 0, [0]);
      await touch('touchEnd', ben, 0, []);
      expect(buzz).toHaveBeenCalledTimes(1);
      expect(here(MOVED)).toBeOnTheScreen();
      expect(person('Ben')).not.toBeChecked();
      await wait(SETTLED);
      await finger('Ben', wait);
      expect(person('Ben')).toBeChecked();
    });
    frame.mockRestore();
  });

  it('gives Undo back a few seconds after a refused tap, and is felt and spoken again for each', async () => {
    groupOf('Ann', 'Ben', 'Cy');
    await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Ann' });
    const buzz = jest.mocked(Haptics.notificationAsync);
    await byHand(async (wait) => {
      await finger('Ann', wait);
      await wait(FOLD_WAIT_MS);
      buzz.mockClear();
      announce.mockClear();
      await finger('Ben', wait, 40);
      await finger('Ben', wait, 40);
      expect(buzz).toHaveBeenCalledTimes(2);
      expect(announce.mock.calls).toEqual([[MOVED], [MOVED]]);
      // The words are whole, on as many lines as they need.
      for (const words of ['The list just moved, so nobody was marked', 'Tap the name again.']) expect(screen.getByText(words).props.numberOfLines).toBeUndefined();
      await wait(3900);
      expect(here(MOVED)).toBeOnTheScreen();
      await wait(100);
      expect(here('Ann is here')).toBeOnTheScreen();
      await undo();
      expect(lastPush().args).toMatchObject({ presentTravellerIds: [] });
    });
  });

  describe('a refused tap moves no name, and nor does its end', () => {
    /** What the phone would lay out, by the styles drawn: the test has no layout of its own. */
    const LIST_AND_BAR = 620;
    /** The words' lines at this width, at about half the type's size for each letter. */
    const barHeight = (width: number, fontScale: number) => {
      const button = screen.queryByRole('button', { name: 'Undo' }) ? 100 : 0;
      const lines = within(screen.getByTestId('count-bar')).getAllByText(/./).filter((words) => words.props.children !== 'Undo');
      const tall = lines.reduce((sum, words) => {
        const size = 17 * Math.min(fontScale, words.props.maxFontSizeMultiplier as number);
        const wanted = Math.ceil((String(words.props.children).length * size * 0.5) / (width - 68 - button));
        return sum + Math.min(wanted, (words.props.numberOfLines as number | undefined) ?? wanted) * size * 1.3;
      }, 12);
      return Math.max(60, tall);
    };
    /** The room taken from the list: a fixed height where one is set, else what is in it, unless that lies over the list. */
    const taken = (width: number, fontScale: number) => {
      const bar = screen.queryByTestId('count-bar');
      if (!bar) return 0;
      const around = [bar.parent, bar.parent?.parent].map((node) => StyleSheet.flatten(node?.props.style) ?? {});
      const fixed = around.find((style) => typeof style.height === 'number');
      if (fixed) return fixed.height as number;
      return around.some((style) => style.position === 'absolute') ? 0 : barHeight(width, fontScale) + 12;
    };
    /** Lays the bar out, then the list in what it leaves; the list's height and each name's own. */
    const layOut = async (width: number, fontScale: number) => {
      const bar = taken(width, fontScale);
      const room = screen.queryByTestId('bar-room');
      if (room) await fireEvent.layout(room, { height: bar, width, x: 0, y: 0 });
      let box = screen.getByTestId('people-list').parent;
      // The list measures itself further in; the names' box is the one set out to the screen's edges.
      while (box && StyleSheet.flatten(box.props.style)?.marginLeft === undefined) box = box.parent;
      await fireEvent.layout(box!, { height: LIST_AND_BAR - bar, width, x: 0, y: 0 });
      const rows = names().map((name) => {
        const inner = person(name).children[0];
        return typeof inner === 'object' ? (StyleSheet.flatten(inner.props.style).minHeight as number) : null;
      });
      return { list: LIST_AND_BAR - bar, rows };
    };

    const phones = [
      ['beside the coach', { width: 402 }],
      ['at 360 px wide', { width: 360 }],
      ['at the largest text', { fontScale: 3.1, width: 402 }],
    ] as const;
    it.each(phones.flatMap(([where, window]) => [2, 4, 5, 6, 7, 8, 9, 12].map((left) => ({ left, where, window }))))('$where, with $left names left', async ({ left, window }) => {
      phone(window);
      const fontScale = 'fontScale' in window ? window.fontScale : 1;
      const lay = () => layOut(window.width, fontScale);
      const called = Array.from({ length: left + 1 }, (_, index) => `P${String(index).padStart(2, '0')}`);
      groupOf(...called);
      await renderHeadcount();
      await screen.findByRole('checkbox', { name: 'P00' });
      await byHand(async (wait) => {
        await finger('P00', wait);
        await wait(FOLD_WAIT_MS);
        const before = await lay();
        // The case at stake: these names share the list's height.
        if ('width' in window && window.width === 402 && fontScale === 1 && left < 9) expect(before.rows[0]).toBeGreaterThan(60);
        await finger('P01', wait, 40);
        expect(here(MOVED)).toBeOnTheScreen();
        expect(await lay()).toEqual(before);
        await wait(4000);
        expect(screen.queryByText('Tap the name again.')).not.toBeOnTheScreen();
        expect(await lay()).toEqual(before);
        // Refused again, and then the name is tapped while the words are there.
        await undo();
        await wait(SETTLED);
        await finger('P00', wait, 40);
        await wait(FOLD_WAIT_MS);
        await lay();
        await finger('P02', wait, 40);
        expect(here(MOVED)).toBeOnTheScreen();
        await wait(SETTLED);
        await finger('P02', wait);
        expect(person('P02')).toBeChecked();
      });
    });

    it('takes no room for them in a name search that had no bar', async () => {
      await renderHeadcount();
      await screen.findByRole('checkbox', { name: 'Zed Example' });
      await byHand(async (wait) => {
        await fireEvent.press(screen.getByRole('button', { name: 'Find a name' }));
        const field = screen.getAllByLabelText('Find a name').find((node) => node.props.onChangeText)!;
        const before = taken(402, 1);
        await fireEvent.changeText(field, 'exam');
        await layOut(402, 1);
        await finger('Bina Example, Bus 2, to mark', wait, 40);
        expect(here(MOVED)).toBeOnTheScreen();
        expect(taken(402, 1)).toBe(before);
      });
    });
  });

  /** Every order in which two fingers can come down and lift. The first on a row gets the press, once the last has lifted. */
  const orders = [
    ['down 0', 'down 1', 'up 0', 'up 1'],
    ['down 0', 'down 1', 'up 1', 'up 0'],
    ['down 1', 'down 0', 'up 0', 'up 1'],
    ['down 1', 'down 0', 'up 1', 'up 0'],
  ];
  it.each(['Ben', 'the coach'].flatMap((other) => orders.map((order) => ({ order, other }))))('marks the name its own finger came down on, with another on $other: $order', async ({ order, other }) => {
    groupOf('Ann', 'Ben', 'Cy');
    await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Ann' });
    await byHand(async (wait) => {
      const rows = [person('Ann'), other === 'Ben' ? person('Ben') : null];
      const pressed = order[0] === 'down 0' || other !== 'Ben' ? 'Ann' : 'Ben';
      let on: number[] = [];
      for (const step of order) {
        const which = step.endsWith('0') ? 0 : 1;
        if (step.startsWith('down')) {
          on.push(which);
          await touch('touchStart', rows[which]!, which, on);
        } else {
          on = on.filter((left) => left !== which);
          if (on.length === 0) await fireEvent.press(person(pressed));
          await touch('touchEnd', rows[which]!, which, on);
        }
        await wait(60);
      }
      expect(mockSync.enqueue).toHaveBeenCalledTimes(1);
      expect(lastPush().args).toMatchObject({ presentTravellerIds: [pressed] });
    });
  });

  describe('when nobody is left to mark', () => {
    const coaches = async () => {
      await renderHeadcount();
      await screen.findByRole('checkbox', { name: 'Zed Example' });
    };

    it('says so soon after the last name, and not while a finger is down', async () => {
      await coaches();
      await byHand(async (wait) => {
        await finger('Zed Example', wait);
        await wait(920);
        await finger('Asha Example', wait);
        await wait(DONE_WAIT_MS - 1);
        expect(screen.queryByTestId('group-done')).not.toBeOnTheScreen();
        await wait(1);
        expect(screen.getByTestId('group-done')).toBeOnTheScreen();
      });
    });

    it('keeps the names under a finger that is down as the wait ends, and counts its tap', async () => {
      await coaches();
      await byHand(async (wait) => {
        for (const name of ['Zed Example', 'Asha Example']) await finger(name, wait);
        await wait(DONE_WAIT_MS - 100);
        mockSync.enqueue.mockClear();
        await finger('Asha Example', wait, 1000);
        expect(names()).toHaveLength(2);
        expect(person('Asha Example')).not.toBeChecked();
        expect(mockSync.enqueue).toHaveBeenCalledTimes(1);
        // Someone is to mark again: the long wait.
        await wait(FOLD_WAIT_MS - 1);
        expect(names()).toHaveLength(2);
      });
    });

    it('refuses a tap meant for the last name that lands on the next coach’s button', async () => {
      await coaches();
      await byHand(async (wait) => {
        for (const name of ['Zed Example', 'Asha Example']) await finger(name, wait);
        await wait(DONE_WAIT_MS + 100);
        mockSync.enqueue.mockClear();
        const next = screen.getByRole('button', { name: 'Mark Bus 2' });
        await touch('touchStart', next, 0, [0]);
        await wait(80);
        await fireEvent.press(next);
        await touch('touchEnd', next, 0, []);
        expect(screen.getByRole('radio', { name: 'Bus 1, all here' })).toBeChecked();
        expect(mockSync.enqueue).not.toHaveBeenCalled();
        expect(here(MOVED)).toBeOnTheScreen();
        await wait(4000);
        await undo();
        expect(lastPush().args).toMatchObject({ presentTravellerIds: ['t_1'] });
      });
    });

    it.each([DONE_WAIT_MS - 100, DONE_WAIT_MS + 100])('brings the last name back with Undo %i ms after it, once, and waits the long wait', async (after) => {
      await coaches();
      await byHand(async (wait) => {
        for (const name of ['Zed Example', 'Asha Example']) await finger(name, wait);
        await wait(after);
        mockSync.enqueue.mockClear();
        await undo();
        expect(mockSync.enqueue).toHaveBeenCalledTimes(1);
        expect(lastPush().args).toMatchObject({ presentTravellerIds: ['t_1'] });
        expect(person('Asha Example')).not.toBeChecked();
        const shown = names();
        await wait(FOLD_WAIT_MS - 1);
        expect(names()).toEqual(shown);
        expect(names()).toContain('Asha Example');
      });
    });
  });

  it('counts a screen reader’s press at any moment: it is for the row that was read out', async () => {
    groupOf('Ann', 'Ben', 'Cy');
    await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Ann' });
    await byHand(async (wait) => {
      await fireEvent.press(person('Ann'));
      await wait(FOLD_WAIT_MS);
      await fireEvent.press(person('Ben'));
      expect(person('Ben')).toBeChecked();
    });
  });

  it('keeps the rows under a finger that is down as the wait ends, and counts it', async () => {
    groupOf('Ann', 'Ben', 'Cy');
    await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Ann' });
    await byHand(async (wait) => {
      await finger('Ann', wait);
      await wait(FOLD_WAIT_MS - 100);
      await touch('touchStart', person('Ben'), 0, [0]);
      await wait(1000);
      expect(names()).toEqual(['Ann', 'Ben', 'Cy']);
      await fireEvent.press(person('Ben'));
      await touch('touchEnd', person('Ben'), 0, []);
      // Ann's row goes with the lift: it was held long enough.
      expect(names()).toEqual(['Ben', 'Cy']);
      expect(person('Ben')).toBeChecked();
      await wait(FOLD_WAIT_MS);
      expect(names()).toEqual(['Cy']);
    });
  });

  it('sends one mark for each name tapped, at every rhythm from half a second to three', async () => {
    const called = Array.from({ length: 12 }, (_, index) => `Person ${String(index).padStart(2, '0')}`);
    groupOf(...called);
    let seed = 7;
    const view = await renderHeadcount();
    await screen.findByRole('checkbox', { name: called[0] });
    await byHand(async (wait) => {
      const tappedSoFar: string[] = [];
      for (const pace of [500, 1000, 1900, 2000, 3000]) {
        for (const name of called.slice(tappedSoFar.length, tappedSoFar.length + 2)) {
          mockSync.enqueue.mockClear();
          await finger(name, wait);
          tappedSoFar.push(name);
          expect(mockSync.enqueue).toHaveBeenCalledTimes(1);
          expect(lastPush().args).toMatchObject({ presentTravellerIds: [...tappedSoFar] });
          seed = (seed * 16807) % 2147483647;
          await wait(pace * 0.95 + (seed % (pace * 0.1)) - 80);
        }
      }
    });
    await view.unmount();
  });

  it('takes the last mark back with Undo, and never toggles', async () => {
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Zed Example' }));
    await fireEvent.press(person('Asha Example'));
    await undo();
    expect(lastPush().args).toMatchObject({ presentTravellerIds: ['t_1'] });
    expect(person('Asha Example')).not.toBeChecked();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeOnTheScreen();

    // Taken off by hand, there is only that to undo.
    await fireEvent.press(person('Zed Example'));
    expect(here('Zed Example not here. 0 of 3 here')).toBeOnTheScreen();
    await undo();
    expect(lastPush().args).toMatchObject({ presentTravellerIds: ['t_1'] });
  });

  it('leaves the mark off when Undo is pressed twice before the screen draws again', async () => {
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Zed Example' }));
    mockSync.enqueue.mockClear();
    const { onClick } = screen.getByRole('button', { name: 'Undo' }).props as { onClick: (event: object) => void };
    await act(async () => {
      onClick({ stopPropagation: () => undefined });
      onClick({ stopPropagation: () => undefined });
    });
    expect(person('Zed Example')).not.toBeChecked();
    expect(mockSync.enqueue).toHaveBeenCalledTimes(1);
  });

  it('opens the people marked here, so a mistake can be taken off long after', async () => {
    await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Zed Example' });
    await byHand(async (wait) => {
      await fireEvent.press(person('Zed Example'));
      await wait(FOLDED);
      await fireEvent.press(screen.getByRole('button', { name: 'The other 1 is here' }));
      expect(names()).toEqual(['Zed Example']);
      await fireEvent.press(person('Zed Example'));
      expect(person('Zed Example')).not.toBeChecked();
      await fireEvent.press(screen.getByRole('button', { name: '2 to mark' }));
      expect(names().sort()).toEqual(['Asha Example', 'Zed Example']);
    });
  });

  it('finds a name in every coach, marked or not, and marks from there', async () => {
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Asha Example' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Find a name' }));
    expect(screen.queryByRole('radio')).not.toBeOnTheScreen();
    const field = screen.getAllByLabelText('Find a name').find((node) => node.props.onChangeText)!;
    await fireEvent.changeText(field, 'exam');
    expect(names()).toEqual(['Bina Example, Bus 2, to mark', 'Zed Example, Bus 1, to mark', 'Asha Example, Bus 1, here']);
    await fireEvent.press(person('Bina Example, Bus 2, to mark'));
    expect(person('Bina Example, Bus 2, here')).toBeChecked();
    await fireEvent.changeText(field, 'nobody');
    expect(screen.getByText('Nobody on this trip is called nobody.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Close search' }));
    expect(screen.getByLabelText('Bus 1, 1 of 2 here')).toBeOnTheScreen();
  });

  it('lays the search field under the stop’s time, never over it, and leaves out a time that does not fit', async () => {
    // The coaches travel today, not in the fixtures' November.
    mockTrips.pack = { ...fullPack, batches: fullPack.batches.map(({ id, label }) => ({ id, label })), plans: undefined, schedule: { ...fullPack.schedule, itineraryText: `Day 1 (${localDay(Date.now())}): 23:59 Gondola to Kongdoori.` }, travelEndDate: localDay(Date.now()), travelStartDate: localDay(Date.now()) };
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('button', { name: 'Find a name' }));
    const lies = StyleSheet.flatten(screen.getByTestId('name-search').props.style);
    expect(lies.position).toBeUndefined();
    expect(lies.top ?? lies.marginTop).toBeUndefined();
    const width = (id: string, value: number) => fireEvent(screen.getByTestId(id, { includeHiddenElements: true }), 'layout', { nativeEvent: { layout: { height: 20, width: value, x: 0, y: 0 } } });
    await width('stop-title', 200);
    await width('next-line-width', 180);
    expect(screen.getByTestId('next-line')).toHaveTextContent(/^Next 23:59/);
    await width('next-line-width', 201);
    expect(screen.queryByTestId('next-line')).not.toBeOnTheScreen();
  });

  it('calls someone still to mark, and never marks them by it', async () => {
    await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Zed Example' });
    const calls = screen.queryAllByRole('button', { name: /^Call / });
    expect(calls).toHaveLength(fullPack.roster.filter((entry) => entry.batchId === 'tb_1' && entry.phone && entry.travelling).length);
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
    await fireEvent.press(calls[0]!);
    expect(open).toHaveBeenCalledWith(expect.stringMatching(/^tel:\+?\d+$/));
    expect(mockSync.enqueue).not.toHaveBeenCalled();
  });

  it('says who a child travels with', async () => {
    mockTrips.pack = { ...fullPack, roster: fullPack.roster.map((entry) => (entry.id === 't_1' ? { ...entry, guardians: [{ fullName: 'Asha Example', id: 't_2' }], isMinor: true as const } : entry)) };
    await renderHeadcount();
    expect(await screen.findByText('Child, with Asha Example')).toBeOnTheScreen();
  });

  it('puts a child under its parent, and moves neither while people are marked', async () => {
    const [someone] = fullPack.roster;
    const adult = (name: string) => ({ ...someone!, id: name, name });
    mockTrips.pack = { ...fullPack, roster: [{ ...adult('Abe'), guardians: [{ fullName: 'Cleo', id: 'Cleo' }], isMinor: true as const }, adult('Ben'), adult('Cleo'), adult('Dan')] };
    await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Ben' });
    // The list places its rows itself, so the order on screen is that of their tops.
    const top = (row: ReturnType<typeof person>) => {
      for (let at = row.parent; at; at = at.parent) {
        const place = StyleSheet.flatten(at.props.style);
        if (place?.position === 'absolute' && typeof place.top === 'number') return place.top;
      }
      throw new Error('no place');
    };
    const rows = () => screen.getAllByRole('checkbox').sort((left, right) => top(left) - top(right)).map((row) => (row.props.accessibilityLabel as string).split(',')[0]);
    await byHand(async (wait) => {
      expect(rows()).toEqual(['Ben', 'Cleo', 'Abe', 'Dan']);
      await fireEvent.press(person('Cleo'));
      expect(rows()).toEqual(['Ben', 'Cleo', 'Abe', 'Dan']);
      await wait(FOLDED);
      expect(rows()).toEqual(['Ben', 'Abe', 'Dan']);
      await undo();
      expect(rows()).toEqual(['Ben', 'Cleo', 'Abe', 'Dan']);
      // Opened again with the parent marked, the child is in its place by name.
      await fireEvent.press(person('Cleo'));
      await wait(FOLDED);
      await fireEvent.press(screen.getByRole('button', { name: 'The other 1 is here' }));
      await fireEvent.press(screen.getByRole('button', { name: '3 to mark' }));
      expect(rows()).toEqual(['Abe', 'Ben', 'Dan']);
    });
  });

  it('counts a trip without coaches as one group, with no picker', async () => {
    mockTrips.pack = buildTripPack({ batches: [], commandCenter, complete: true, savedAt: Date.now(), tourManagers, travellers: travellers.map((row) => ({ ...row, travelBatchCode: '', travelBatchId: '' })) });
    await renderHeadcount();
    expect(await screen.findByLabelText('Everyone, 0 of 3 here')).toBeOnTheScreen();
    expect(screen.queryByRole('radio')).not.toBeOnTheScreen();
  });

  it('says so when nobody on the trip is travelling, instead of counting 0 of 0', async () => {
    mockTrips.pack = { ...fullPack, roster: fullPack.roster.map((entry) => ({ ...entry, travelling: false })) };
    await renderHeadcount();
    expect(await screen.findByLabelText(/^Nobody on this trip is travelling/)).toBeOnTheScreen();
    expect(screen.queryByText(/0 of 0|is marked/)).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /new stop/i })).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('never says everyone is here over a roster that did not fully load, and offers to refresh it', async () => {
    mockTrips.pack = { ...fullPack, complete: false };
    await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Zed Example' });
    expect(screen.getByLabelText('Some travellers did not load')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Refresh' }));
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    await byHand(async (wait) => {
      for (const name of ['Zed Example', 'Asha Example']) await fireEvent.press(person(name));
      await wait(FOLDED);
      expect(screen.getByText('2 marked on Bus 1')).toBeOnTheScreen();
      expect(screen.queryByText(/everyone|all here|^all/i)).not.toBeOnTheScreen();
    });
  });

  it('shows whether the count has reached the office, and lets a refused one be retried or stopped', async () => {
    const view = await renderHeadcount();
    const redraw = () => act(async () => view.rerender(withTheme(<AppStoreProvider fallback={null}><Headcount /></AppStoreProvider>)));
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Asha Example' }));
    const [queued] = enqueuePush([], lastPush(), 'staff_1', Date.now());
    if (!queued) throw new Error('no item');
    const starts = [slot()];

    mockSync.items = [queued];
    await redraw();
    expect(screen.getByLabelText('Waiting to sync')).toBeOnTheScreen();
    starts.push(slot());

    // Sent, with Undo still there: nothing waits, so the line says nothing, and keeps its room.
    mockSync.items = [syncedAt(queued, Date.now(), 1)];
    await redraw();
    expect(screen.queryByLabelText(/Waiting to sync|Synced/)).not.toBeOnTheScreen();
    starts.push(slot());
    // Who the office left out stays one tap away.
    await fireEvent.press(screen.getByRole('button', { name: 'See note' }));
    expect(screen.getByText(/1 marked traveller is not in your group/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await undo();
    expect(screen.getByLabelText(/^Synced to office \d{2}:\d{2}$/)).toBeOnTheScreen();
    starts.push(slot());

    mockSync.items = [refusedWith(queued, 'The office did not accept this.')];
    await redraw();
    expect(screen.getByLabelText('Not synced to the office')).toBeOnTheScreen();
    starts.push(slot());
    await fireEvent.press(screen.getByRole('button', { name: 'See why' }));
    expect(screen.getByText('The office did not accept this.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockSync.retry).toHaveBeenCalledWith([queued.key]);

    // Stop sending asks nothing: the refusal leaves, and Undo within the toast's time brings it back.
    const stopSending = async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'See why' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Stop sending' }));
    };
    await stopSending();
    expect(alert).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenLastCalledWith('Stopped sending', 'removed', expect.objectContaining({ detail: expect.stringMatching(/stays on this phone/) }));
    expect(screen.queryByLabelText('Not synced to the office')).not.toBeOnTheScreen();
    starts.push(slot());
    const shown = showing()!;
    await act(async () => {
      mockLeave(shown, true);
      shown.extra.action?.onPress();
    });
    expect(screen.getByLabelText('Not synced to the office')).toBeOnTheScreen();
    expect(mockSync.discard).not.toHaveBeenCalled();
    // Without Undo, it is given up once the toast goes.
    await stopSending();
    await toastExpires();
    expect(mockSync.discard).toHaveBeenCalledWith([queued.key]);

    // The line is one height through all of it, so no name ever moves for it.
    expect(starts).toEqual(starts.map(() => ({ height: 44 })));
  });

  it('uncovers the names when the reason for an open sheet goes away, and does not open it again by itself', async () => {
    const view = await renderHeadcount();
    const show = (items: SyncItem[]) => {
      mockSync.items = items;
      return act(async () => view.rerender(withTheme(<AppStoreProvider fallback={null}><Headcount /></AppStoreProvider>)));
    };
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Asha Example' }));
    const [queued] = enqueuePush([], lastPush(), 'staff_1', Date.now());
    if (!queued) throw new Error('no item');
    const refused = refusedWith(queued, 'The office did not accept this.');
    for (const [press, items] of [['See why', [refused]], ['See note', [syncedAt(queued, Date.now(), 1)]]] as const) {
      await show([...items]);
      await fireEvent.press(screen.getByRole('button', { name: press }));
      // Covered: a screen reader is kept in the sheet.
      expect(names()).toEqual([]);
      await show([queued]);
      expect(screen.queryByRole('button', { name: 'Close' })).not.toBeOnTheScreen();
      expect(names()).toContain('Asha Example');
      await show([...items]);
      expect(screen.queryByRole('button', { name: 'Close' })).not.toBeOnTheScreen();
    }
  });

  it('says how many marks wait while there is no connection', async () => {
    queueAsTheAppDoes();
    setFakes((previous) => ({ ...previous, connection: 'offline' }));
    try {
      await renderHeadcount();
      await fireEvent.press(await screen.findByRole('checkbox', { name: 'Asha Example' }));
      await fireEvent.press(person('Zed Example'));
      expect(screen.getByLabelText('Offline · 2 waiting, saved on this phone')).toBeOnTheScreen();
      const [words] = screen.getAllByText(/^Offline/);
      expect(words?.props.numberOfLines).toBe(1);
      expect(StyleSheet.flatten(words?.props.style).flexShrink).toBe(1);
    } finally {
      setFakes(() => REAL);
    }
  });

  it('counts nobody as waiting once a mark the office never had is taken back', async () => {
    queueAsTheAppDoes();
    setFakes((previous) => ({ ...previous, connection: 'offline' }));
    try {
      await renderHeadcount();
      await fireEvent.press(await screen.findByRole('checkbox', { name: 'Asha Example' }));
      expect(screen.getByLabelText('Offline · 1 waiting, saved on this phone')).toBeOnTheScreen();
      await undo();
      expect(screen.getByLabelText('Offline. Marks are saved on this phone')).toBeOnTheScreen();
      await fireEvent.press(person('Zed Example'));
      await fireEvent.press(person('Asha Example'));
      await undo();
      expect(screen.getByLabelText('Offline · 1 waiting, saved on this phone')).toBeOnTheScreen();
    } finally {
      setFakes(() => REAL);
    }
  });

  it("offers a stop the office refused on an earlier day, which today's record no longer shows", async () => {
    const earlier = (jobCardId: string, clientStopId: string): FieldPush => ({
      args: { clientStopId, clientUpdatedAt: 1, day: '2026-11-05', jobCardId, label: 'Hotel lobby', presentTravellerIds: [], startedAt: 1 },
      kind: 'headcountStop',
    });
    const [refused] = enqueuePush([], earlier(fullPack.jobCardId, 'stop-yesterday'), 'staff_1', 1);
    const [otherTrip] = enqueuePush([], earlier('jc_other', 'stop-other'), 'staff_1', 1);
    if (!refused || !otherTrip) throw new Error('no item');
    mockSync.items = [refusedWith(refused, 'This trip is no longer assigned to you.'), refusedWith(otherTrip, 'No.')];
    await renderHeadcount();
    expect(await screen.findByLabelText('Earlier stop not synced')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'See why' }));
    expect(screen.getByText('Hotel lobby, 5 Nov')).toBeOnTheScreen();
    expect(screen.getByText('This trip is no longer assigned to you.')).toBeOnTheScreen();
    // Only this trip's: the other trip's refusal is offered when that trip is chosen.
    expect(screen.queryByText('No.')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockSync.retry).toHaveBeenCalledWith([refused.key]);

    // Also with the stops, whatever the line says.
    await fireEvent.press(screen.getByRole('button', { name: /^Start of day/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Stop sending' }));
    await toastExpires();
    expect(mockSync.discard).toHaveBeenCalledWith([refused.key]);
  });

  it('redraws only the tapped row of a 300-person list, and writes only that traveller', async () => {
    const [someone] = fullPack.roster;
    if (!someone) throw new Error('no traveller');
    const roster = Array.from({ length: 300 }, (_, index) => ({ ...someone, id: `t_big_${index}`, name: `Traveller ${index + 1}` }));
    mockTrips.pack = { ...fullPack, roster };
    await renderHeadcount();
    expect(await screen.findByLabelText('Bus 1, 0 of 300 here')).toBeOnTheScreen();
    // FlashList fills the space near the screen over a few frames; wait until it has.
    let before: string[] = [];
    while (before.length !== names().length) {
      before = names();
      await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    }
    // Virtualized: only the rows near the screen are mounted, not all 300.
    expect(before.length).toBeGreaterThan(5);
    expect(before.length).toBeLessThan(30);
    const drawn = jest.mocked(SeatMark);

    drawn.mockClear();
    const writes = jest.spyOn(mockStore, 'setJSON');
    await fireEvent.press(person('Traveller 2'));
    expect(await screen.findByLabelText('Bus 1, 1 of 300 here')).toBeOnTheScreen();
    expect(person('Traveller 2')).toBeChecked();
    // One row, drawn once: as many as the screen before this one drew.
    expect(drawn.mock.calls.map(([props]) => props.here)).toEqual([true]);

    // The day's record is saved with the first tap only; after that a tap writes one row.
    const day = localDay(Date.now());
    const pushed = lastPush();
    const stop = pushed.kind === 'headcountStop' ? pushed.args.clientStopId : '';
    expect(writes.mock.calls.map(([key]) => key)).toEqual([
      headcountKey(fullPack.jobCardId, day),
      headcountMarkKey(fullPack.jobCardId, day, { stopId: stop, travellerId: 't_big_1' }),
    ]);
    drawn.mockClear();
    writes.mockClear();
    await fireEvent.press(person('Traveller 5'));
    expect(await screen.findByLabelText('Bus 1, 2 of 300 here')).toBeOnTheScreen();
    expect(drawn.mock.calls.map(([props]) => props.here)).toEqual([true]);
    expect(writes.mock.calls.map(([key]) => key)).toEqual([
      headcountMarkKey(fullPack.jobCardId, day, { stopId: stop, travellerId: 't_big_4' }),
    ]);
  });

  it.each([
    ['a narrow phone', { width: 360 }],
    ['large text', { fontScale: 3.1 }],
  ])('keeps every part on %s, with the coach over the names', async (_, window) => {
    phone(window);
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Zed Example' }));
    expect(screen.getByLabelText('Bus 1, 1 of 2 here')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Start of day/ })).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Bus 2, 1 to mark' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeOnTheScreen();
  });

  it('leaves a tap on the status bar to the names, not to the coaches that slide sideways', async () => {
    await renderHeadcount();
    await screen.findByRole('checkbox', { name: 'Zed Example' });
    await fireEvent(screen.getByLabelText('Coach'), 'layout', { nativeEvent: { layout: { height: 58, width: 360, x: 0, y: 0 } } });
    await fireEvent(screen.getByTestId('picker-width', { includeHiddenElements: true }), 'layout', { nativeEvent: { layout: { height: 40, width: 300, x: 0, y: 0 } } });
    expect(screen.getByTestId('picker-sideways').props.scrollsToTop).toBe(false);
  });

  it('shows the states the specimen screen fakes, without saving or sending them', async () => {
    setFakes((previous) => ({ ...previous, headcount: 'allClear', refusedStop: 'refused' }));
    try {
      await renderHeadcount();
      expect(await screen.findByLabelText(/^All 3 here/)).toBeOnTheScreen();
      expect(screen.getByLabelText('Not synced to the office')).toBeOnTheScreen();
      expect(mockSync.enqueue).not.toHaveBeenCalled();
    } finally {
      setFakes(() => REAL);
    }
  });

  it('draws from the dark tokens alone in the dark', async () => {
    await renderHeadcount(darkTheme);
    expect(await screen.findByLabelText('Bus 1, 0 of 2 here')).toBeOnTheScreen();
    expect(lightColoursDrawn()).toEqual([]);
    expect(faintWords(darkTheme)).toEqual([]);
  });
});
