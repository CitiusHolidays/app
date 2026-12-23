import type { KeyValueStore } from '@citius/data';
import { type AppTheme, Avatar } from '@citius/ui';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { AccessibilityInfo, Alert, StyleSheet } from 'react-native';

import Headcount from '@/app/headcount';
import { refusedWith, syncedAt } from '@/features/field-sync/fixtures';
import { REAL, setFakes } from '@/features/specimens/fakes';
import type { FieldPush, SyncItem } from '@/features/field-sync/queue';
import { enqueuePush, syncKey } from '@/features/field-sync/queue';
import { batches, commandCenter, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { buildTripPack, type TripPack } from '@/features/trip-pack/trip-pack';
import { AppStoreProvider } from '@/lib/app-store';
import type { ToastExtra } from '@/lib/toast-model';
import { darkTheme, faintWords, lightColoursDrawn, renderWithTheme, withTheme } from '@/test/render';
import { unseenBy } from '@/test/unseen';

import { headcountKey, headcountMarkKey, localDay, startHeadcount, togglePresent } from './headcount';

// Every traveller row draws one Avatar, so its calls count the rows that rendered.
jest.mock('@citius/ui', () => {
  const actual = jest.requireActual('@citius/ui');
  return { ...actual, Avatar: jest.fn(actual.Avatar) };
});

// The specimen takes are a dev setting kept on the phone; here, in memory only.
jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: { getItemSync: () => null, setItemSync: () => undefined } }));

let mockStore: KeyValueStore;
jest.mock('@/lib/storage/device-store', () => ({ openDeviceStore: async () => mockStore }));

const fullPack = buildTripPack({ batches, commandCenter, complete: true, savedAt: Date.now(), tourManagers, travellers });
const mockTrips: { pack: TripPack } = { pack: fullPack };
jest.mock('@/features/trips/trips-context', () => ({
  useTrips: () => ({ pack: mockTrips.pack, selected: { id: mockTrips.pack.jobCardId } }),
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

// Every mocked host view shares one `measureInWindow`. The screen's own area fills the window
// under the header; the count sits at `heroY` (scrolled away when negative).
const nativeMethods = jest.requireActual('@react-native/jest-preset/jest/MockNativeMethods').default as { measureInWindow: jest.Mock };
function placeCount(heroY: number) {
  nativeMethods.measureInWindow.mockImplementation(function (this: { props: { style?: unknown } }, done: (x: number, y: number, width: number, height: number) => void) {
    if (this.props.style) done(0, 100, 390, 700);
    else done(0, heroY, 390, 200);
  });
}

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

/** Undo is pressed on the last toast. */
async function pressUndo() {
  const shown = showing();
  const action = shown?.extra.action;
  if (!shown || action?.label !== 'Undo') throw new Error('no Undo showing');
  await act(async () => {
    mockLeave(shown, true);
    action.onPress();
  });
}

/**
 * What sets where the rows start: the island's room above the count, the room the count's last line
 * holds (its widest state, laid out unseen, with every figure as 0: the figures are tabular, so a
 * line of the same shape takes the same width and the same number of lines), and the sync line's
 * slot under it (the pill there, drawn or held hidden, by its height). The slide that carries a
 * change of room is not here: under Jest it is always at rest.
 */
const listStart = () => ({
  countLine: screen.queryAllByTestId('count-meta-room', { includeHiddenElements: true }).map((line) => textOf(line).replace(/\d/g, '0')),
  room: StyleSheet.flatten(screen.getByTestId('island-room', { includeHiddenElements: true }).props.style).height as number,
  syncSlot: screen
    .queryAllByLabelText(/^(Waiting to sync|Synced to office)/, { includeHiddenElements: true })
    .map((pill) => StyleSheet.flatten(pill.props.style).minHeight as number),
});

/** Whether the count's "Updated" time can be seen (its room is held unseen either way). */
const timeSeen = () =>
  screen
    .queryAllByText(/Updated \d{2}:\d{2}$/, { includeHiddenElements: true })
    .some((line) => unseenBy(line) === null);

/** All the characters a text draws, its nested spans' included. */
function textOf(node: { readonly children: readonly unknown[] }): string {
  return node.children.map((child) => (typeof child === 'string' ? child : textOf(child as typeof node))).join('');
}

/** The island arriving as it does on a phone: its entrance opens the room, then its layout reports its size. */
async function islandArrives(label: string) {
  const island = screen.getByLabelText(label);
  const height = 36 + 2 * StyleSheet.hairlineWidth;
  await act(async () => {
    (island.props.entering as (values: { targetHeight: number }) => unknown)({ targetHeight: height });
  });
  // The lane around the capsule is what measures it.
  let lane = island.parent;
  while (lane && !lane.props.onLayout) lane = lane.parent;
  if (!lane) throw new Error('no lane measures the island');
  await fireEvent(lane, 'layout', { nativeEvent: { layout: { height, width: 240 } } });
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
  beforeEach(() => {
    mockStore = jest.requireActual('@citius/data').createMemoryStore();
    mockTrips.pack = fullPack;
    mockSync.discard.mockReset();
    mockSync.enqueue.mockReset();
    mockSync.retry.mockReset();
    mockSync.items = [];
    mockShown.length = 0;
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });
  afterEach(() => {
    announce.mockRestore();
    alert.mockRestore();
  });

  it('counts travellers as they are tapped, lists who is not marked, and announces the count on iOS', async () => {
    await renderHeadcount();
    expect(await screen.findByLabelText('0 of 3 here')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Asha Example' }));
    expect(await screen.findByLabelText('1 of 3 here')).toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: 'Asha Example' })).toBeChecked();
    expect(announce).toHaveBeenCalledWith('1 of 3 here');

    await fireEvent.press(screen.getByRole('radio', { name: 'Bus 2' }));
    expect(await screen.findByLabelText('0 of 1 here')).toBeOnTheScreen();
    expect(screen.queryByRole('checkbox', { name: 'Asha Example' })).not.toBeOnTheScreen();
  });

  it('shows nothing to tap until today’s record is read, so an early tap cannot overwrite it', async () => {
    const day = localDay(Date.now());
    const saved = togglePresent(startHeadcount(fullPack.jobCardId, Date.now()), 't_1', Date.now());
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
    expect(screen.queryByRole('button', { name: 'Start new stop' })).not.toBeOnTheScreen();

    await act(async () => release());
    expect(await screen.findByLabelText('1 of 3 here')).toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: 'Zed Example' })).toBeChecked();
    expect(mockSync.enqueue).not.toHaveBeenCalled();
  });

  it('offers Undo instead of asking, then starts the stop with nobody marked and lists the stop it left', async () => {
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Zed Example' }));
    await fireEvent.changeText(screen.getByLabelText('Next stop'), 'Temple car park');
    await fireEvent.press(screen.getByRole('button', { name: 'Start new stop' }));
    expect(alert).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenLastCalledWith(
      'Starting Temple car park',
      'done',
      expect.objectContaining({ detail: "Start of day stays in today's record: 1 of 3 here." })
    );

    // Undo changes nothing, and puts the typed name back.
    await pressUndo();
    expect(screen.getByLabelText('1 of 3 here')).toBeOnTheScreen();
    expect(screen.getByLabelText('Next stop').props.value).toBe('Temple car park');

    await fireEvent.press(screen.getByRole('button', { name: 'Start new stop' }));
    expect(screen.getByLabelText('1 of 3 here')).toBeOnTheScreen();
    await toastExpires();
    expect(await screen.findByLabelText('0 of 3 here')).toBeOnTheScreen();
    expect(screen.getByText(/Headcount · Temple car park/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Next stop').props.value).toBe('');
    expect(screen.getByText('Earlier today')).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Start of day, Started \d{2}:\d{2} · 1 of 3 here$/)).toBeOnTheScreen();
  });

  it("starts from the keyboard's Go key too, without reaching for the button", async () => {
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Zed Example' }));
    const field = screen.getByLabelText('Next stop');
    await fireEvent.changeText(field, 'Lunch stop');
    await fireEvent(field, 'submitEditing');
    await toastExpires();
    expect(await screen.findByLabelText('0 of 3 here')).toBeOnTheScreen();
    expect(screen.getByText(/Headcount · Lunch stop/)).toBeOnTheScreen();
  });

  it('starts a waiting stop at the first tap, so the traveller is marked at the new stop', async () => {
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Zed Example' }));
    await fireEvent.changeText(screen.getByLabelText('Next stop'), 'Temple car park');
    await fireEvent.press(screen.getByRole('button', { name: 'Start new stop' }));
    expect(showing()?.extra.action?.label).toBe('Undo');

    // Within the toast's 5 s, Asha is tapped: the stop starts now and its Undo goes with the toast.
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Asha Example' }));
    expect(showing()).toBeNull();
    expect(await screen.findByLabelText('1 of 3 here')).toBeOnTheScreen();
    expect(screen.getByText(/Headcount · Temple car park/)).toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: 'Asha Example' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Zed Example' })).not.toBeChecked();
    expect(lastPush().args).toMatchObject({ label: 'Temple car park', presentTravellerIds: ['t_2'] });
    // The stop it left keeps only its own mark.
    expect(screen.getByLabelText(/^Start of day, Started \d{2}:\d{2} · 1 of 3 here$/)).toBeOnTheScreen();
    await expect(pressUndo()).rejects.toThrow('no Undo showing');
  });

  it('lets the seal say everyone is here when the count is in view, with no toast saying it again', async () => {
    placeCount(120);
    mockToast.mockReset();
    await renderHeadcount();
    const selection = jest.mocked(Haptics.selectionAsync);
    const notification = jest.mocked(Haptics.notificationAsync);
    selection.mockClear();
    notification.mockClear();
    for (const name of ['Zed Example', 'Asha Example']) await fireEvent.press(await screen.findByRole('checkbox', { name }));
    expect(screen.queryByTestId('everyone-seal', { includeHiddenElements: true })).toBeNull();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Bina Example' }));
    expect(await screen.findByLabelText('All 3 here')).toBeOnTheScreen();
    // One tick a mark, and the last mark's success in its place (CH1): one buzz a tap.
    expect(selection).toHaveBeenCalledTimes(2);
    expect(notification).toHaveBeenCalledTimes(1);
    expect(notification).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Success);
    expect(screen.getByTestId('everyone-seal', { includeHiddenElements: true })).toBeOnTheScreen();
    await act(async () => undefined);
    expect(nativeMethods.measureInWindow).toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('toasts everyone here when the last tap comes with the count scrolled out of sight', async () => {
    placeCount(-600);
    mockToast.mockReset();
    await renderHeadcount();
    for (const name of ['Zed Example', 'Asha Example', 'Bina Example']) await fireEvent.press(await screen.findByRole('checkbox', { name }));
    await act(async () => undefined);
    expect(mockToast).toHaveBeenCalledTimes(1);
    expect(mockToast).toHaveBeenCalledWith("Everyone's here", 'done', expect.objectContaining({ graphic: { kind: 'ticks', on: 3, total: 3 } }));
  });

  it('sends each change of the stop to the office, as a count of the whole group', async () => {
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Asha Example' }));
    expect(lastPush()).toMatchObject({ args: { jobCardId: fullPack.jobCardId, label: 'Start of day', presentTravellerIds: ['t_2'] }, kind: 'headcountStop' });
    const firstStop = lastPush().args;

    await fireEvent.press(screen.getByRole('radio', { name: 'Bus 2' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Bina Example' }));
    expect(lastPush().args).toMatchObject({ presentTravellerIds: ['t_2', 't_3'] });
    expect(lastPush().args).not.toHaveProperty('travelBatchId');
    expect(syncKey(lastPush())).toBe(syncKey({ args: firstStop, kind: 'headcountStop' } as FieldPush));

    await fireEvent.changeText(screen.getByLabelText('Next stop'), 'Temple car park');
    await fireEvent.press(screen.getByRole('button', { name: 'Start new stop' }));
    await toastExpires();
    expect(lastPush().args).toMatchObject({ label: 'Temple car park', presentTravellerIds: [] });
  });

  it('names the batch only when one is chosen, when nobody is left to mark', async () => {
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('tab', { name: 'Not marked' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Bus 2' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Bina Example' }));
    expect(await screen.findByLabelText('Everyone in Bus 2 is marked.')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('radio', { name: 'Everyone' }));
    for (const name of ['Zed Example', 'Asha Example']) await fireEvent.press(screen.getByRole('checkbox', { name }));
    expect(await screen.findByLabelText('Everyone here is marked.')).toBeOnTheScreen();
  });

  it('keeps its place after the last mark of "Not marked": the words take the rows\' place, at their height', async () => {
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('tab', { name: 'Not marked' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Bus 2' }));
    const above = listStart();
    // Bus 2's caption and its one traveller, laid out at FlashList's 100 pt a row under Jest.
    const rows = 200;

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Bina Example' }));
    expect(await screen.findByLabelText('Everyone in Bus 2 is marked.')).toBeOnTheScreen();
    // The words are the list's one item, where the rows were, holding their height: the list does not
    // get shorter under the place the screen is scrolled to, and nothing above the rows changed.
    const place = screen.getByTestId('headcount-empty');
    expect(within(place).getByLabelText('Everyone in Bus 2 is marked.')).toBeOnTheScreen();
    expect(StyleSheet.flatten(place.props.style).minHeight).toBe(rows);
    expect(listStart()).toEqual(above);
    expect(screen.queryByRole('checkbox')).not.toBeOnTheScreen();

    // A filter chosen afterwards starts the list afresh: there is no place to keep.
    await fireEvent.press(screen.getByRole('tab', { name: 'All' }));
    await fireEvent.press(screen.getByRole('tab', { name: 'Not marked' }));
    expect(StyleSheet.flatten(screen.getByTestId('headcount-empty').props.style).minHeight).toBe(0);
  });

  it('holds only the last row\'s room when the last few are marked in quick succession (#95 F2)', async () => {
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('tab', { name: 'Not marked' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Bus 1' }));
    // Zed and Asha marked within the linger: both rows are still drawn at the second tap. Zed's row
    // leaves first, so the words take the room of Bus 1's caption and Asha's row alone.
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Zed Example' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Asha Example' }));
    expect(await screen.findByLabelText('Everyone in Bus 1 is marked.')).toBeOnTheScreen();
    expect(StyleSheet.flatten(screen.getByTestId('headcount-empty').props.style).minHeight).toBe(200);
  });

  it('says so when nobody on the trip is travelling, instead of counting 0 of 0', async () => {
    mockTrips.pack = { ...fullPack, roster: fullPack.roster.map((entry) => ({ ...entry, travelling: false })) };
    await renderHeadcount();
    expect(await screen.findByLabelText(/^Nobody on this trip is travelling/)).toBeOnTheScreen();
    expect(screen.queryByLabelText('0 of 0 here')).not.toBeOnTheScreen();
    expect(screen.queryByText(/is marked/)).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Start new stop' })).not.toBeOnTheScreen();
  });

  it('shows whether the count has reached the office, and lets a refused one be retried or stopped', async () => {
    await renderHeadcount();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Asha Example' }));
    const [queued] = enqueuePush([], lastPush(), 'staff_1', Date.now());
    if (!queued) throw new Error('no item');

    mockSync.items = [queued];
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Zed Example' }));
    expect(screen.getByLabelText('Waiting to sync')).toBeOnTheScreen();

    mockSync.items = [syncedAt(queued, Date.now(), 1)];
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Zed Example' }));
    expect(screen.getByLabelText(/^Synced to office \d{2}:\d{2}$/)).toBeOnTheScreen();
    expect(screen.getByText(/1 marked traveller is not in your group/)).toBeOnTheScreen();

    mockSync.items = [refusedWith(queued, 'The office did not accept this.')];
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Zed Example' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockSync.retry).toHaveBeenCalledWith([queued.key]);

    // Stop sending asks nothing: the refusal leaves, and Undo within the toast's time brings it back.
    await fireEvent.press(screen.getByRole('button', { name: 'Stop sending' }));
    expect(alert).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenLastCalledWith('Stopped sending', 'removed', expect.objectContaining({ detail: expect.stringMatching(/stays on this phone/) }));
    expect(screen.queryByText('The office did not accept this.')).not.toBeOnTheScreen();
    await pressUndo();
    expect(screen.getByText('The office did not accept this.')).toBeOnTheScreen();
    expect(mockSync.discard).not.toHaveBeenCalled();
    // Without Undo, it is given up once the toast goes.
    await fireEvent.press(screen.getByRole('button', { name: 'Stop sending' }));
    await toastExpires();
    expect(mockSync.discard).toHaveBeenCalledWith([queued.key]);
  });
  it('keeps the list where it is while marks sync and the island comes and goes, so a tap lands on the row it was aimed at', async () => {
    queueAsTheAppDoes();
    const view = await renderHeadcount();
    expect(await screen.findByLabelText('0 of 3 here')).toBeOnTheScreen();
    const starts = [listStart()];

    // The first mark brings "Waiting to sync" and the island.
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Asha Example' }));
    await islandArrives('Sending 1 to the office');
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Zed Example' }));
    expect(await screen.findByLabelText('2 of 3 here')).toBeOnTheScreen();
    starts.push(listStart());

    // The stop lands: "Synced" on the island and in the line.
    const landed = Date.now();
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    try {
      mockSync.items = mockSync.items.map((item) => syncedAt(item, landed));
      await act(async () => view.rerender(withTheme(<AppStoreProvider fallback={null}><Headcount /></AppStoreProvider>)));
      expect(screen.getByLabelText(/^Synced \d{2}:\d{2}$/)).toBeOnTheScreen();
      starts.push(listStart());

      // "Synced" leaves the island after its moment.
      await act(async () => jest.advanceTimersByTime(3000));
      await act(async () => view.rerender(withTheme(<AppStoreProvider fallback={null}><Headcount /></AppStoreProvider>)));
      expect(screen.queryByLabelText(/^Synced \d{2}:\d{2}$/)).not.toBeOnTheScreen();
      starts.push(listStart());
    } finally {
      jest.useRealTimers();
    }

    // The next mark brings the island back.
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Bina Example' }));
    await islandArrives('Sending 1 to the office');
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Bina Example' }));
    starts.push(listStart());

    // The island's room and the sync line's slot are there from the first frame, so nothing above
    // the rows changes height at a mark, at a sync, or as "Synced" leaves.
    expect(starts).toEqual(starts.map(() => starts[0]));
    expect(starts[0]?.room).toBeGreaterThan(0);
    expect(starts[0]?.syncSlot).toHaveLength(1);
    expect(starts[0]?.countLine).toHaveLength(1);
  });

  it('lets each status capsule\'s one-line label shrink to it, so at the largest text it ends in "…" rather than being cut off', async () => {
    const shrinks = (label: string | RegExp) => {
      const text = screen.getByText(label, { includeHiddenElements: true });
      expect(text.props.numberOfLines).toBe(1);
      expect(StyleSheet.flatten(text.props.style).flexShrink).toBe(1);
    };
    queueAsTheAppDoes();
    const view = await renderHeadcount();
    const redraw = () => act(async () => view.rerender(withTheme(<AppStoreProvider fallback={null}><Headcount /></AppStoreProvider>)));
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Asha Example' }));
    // The island while sending, and once the stop lands.
    await islandArrives('Sending 1 to the office');
    shrinks('Sending 1 to the office');
    mockSync.items = mockSync.items.map((item) => syncedAt(item, Date.now()));
    await redraw();
    shrinks(/^Synced \d{2}:\d{2}$/);
    // The orb pill, with the connection gone.
    setFakes((previous) => ({ ...previous, connection: 'offline' }));
    try {
      await redraw();
      shrinks(/^Offline/);
    } finally {
      setFakes(() => REAL);
    }
  });

  it.each([
    ['a trip without buses', 'unbatched'],
    ['one bus chosen', 'Bus 1'],
  ])('keeps the list where it is from the first mark back to none, on %s', async (_, bus) => {
    if (bus === 'unbatched') {
      // No buses on the trip: everyone is counted as one group.
      mockTrips.pack = buildTripPack({ batches: [], commandCenter, complete: true, savedAt: Date.now(), tourManagers, travellers });
    }
    queueAsTheAppDoes();
    await renderHeadcount();
    if (bus !== 'unbatched') await fireEvent.press(await screen.findByRole('radio', { name: bus }));
    expect(await screen.findByLabelText(/^0 of \d+ here$/)).toBeOnTheScreen();
    const starts = [listStart()];
    expect(timeSeen()).toBe(false);
    // Nothing waits to sync yet, so the held pill is out of reach.
    expect(screen.queryByLabelText('Waiting to sync')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Asha Example' }));
    await islandArrives('Sending 1 to the office');
    expect(await screen.findByLabelText(/^1 of \d+ here$/)).toBeOnTheScreen();
    expect(timeSeen()).toBe(true);
    starts.push(listStart());

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Asha Example' }));
    expect(await screen.findByLabelText(/^0 of \d+ here$/)).toBeOnTheScreen();
    expect(timeSeen()).toBe(false);
    starts.push(listStart());

    // The count's "Updated" line keeps its room before the first mark and after the last unmark.
    expect(starts).toEqual(starts.map(() => starts[0]));
    expect(starts[0]?.countLine).toEqual(['Updated 00:00']);
  });

  it('keeps the sync line\'s slot through the Undo of Stop sending, so the list does not move when the Undo goes', async () => {
    mockSync.discard.mockImplementation((keys: string[]) => {
      mockSync.items = mockSync.items.filter((item) => !keys.includes(item.key));
    });
    const view = await renderHeadcount();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Asha Example' }));
    const [queued] = enqueuePush([], lastPush(), 'staff_1', Date.now());
    if (!queued) throw new Error('no item');
    mockSync.items = [refusedWith(queued, 'The office did not accept this.')];
    await act(async () => view.rerender(withTheme(<AppStoreProvider fallback={null}><Headcount /></AppStoreProvider>)));

    await fireEvent.press(screen.getByRole('button', { name: 'Stop sending' }));
    const during = listStart().syncSlot;
    await toastExpires();
    expect(mockSync.discard).toHaveBeenCalledWith([queued.key]);
    // The queue drops the given-up stop, as the real one does.
    await act(async () => view.rerender(withTheme(<AppStoreProvider fallback={null}><Headcount /></AppStoreProvider>)));
    expect(screen.queryByText('The office did not accept this.')).not.toBeOnTheScreen();
    // The held pill, unseen and out of reach, during the Undo and after it.
    expect(during).toHaveLength(1);
    expect(listStart().syncSlot).toEqual(during);
    expect(screen.queryByLabelText('Waiting to sync')).not.toBeOnTheScreen();
  });

  it('holds the sync line\'s pill out of reach on both platforms until something waits to sync', async () => {
    await renderHeadcount();
    expect(await screen.findByLabelText('0 of 3 here')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Waiting to sync')).not.toBeOnTheScreen();
    // Held, it is in the tree for its room, hidden from VoiceOver and from TalkBack.
    const held = screen.getByLabelText('Waiting to sync', { includeHiddenElements: true });
    let wrapper = held.parent;
    while (wrapper && wrapper.props.accessibilityElementsHidden === undefined) wrapper = wrapper.parent;
    expect(wrapper?.props).toEqual(expect.objectContaining({ accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' }));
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
    expect(await screen.findByText('Hotel lobby, 5 Nov')).toBeOnTheScreen();
    expect(screen.getByText('This trip is no longer assigned to you.')).toBeOnTheScreen();
    // Only this trip's: the other trip's refusal is offered when that trip is chosen.
    expect(screen.queryByText('No.')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockSync.retry).toHaveBeenCalledWith([refused.key]);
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
    expect(await screen.findByLabelText('0 of 300 here')).toBeOnTheScreen();
    // FlashList fills the space near the screen over a few frames; wait until it has.
    const mounted = () => screen.getAllByRole('checkbox').map((row) => row.props.accessibilityLabel as string);
    let before: string[] = [];
    while (before.length !== mounted().length) {
      before = mounted();
      await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    }
    // Virtualized: only the rows near the screen are mounted, not all 300.
    expect(before.length).toBeGreaterThan(5);
    expect(before.length).toBeLessThan(30);
    /** The rows already on screen that drew again since the last clear. */
    const drawn = jest.mocked(Avatar);
    const redrawn = () => new Set(drawn.mock.calls.map(([props]) => props.name).filter((name) => before.includes(name)));

    drawn.mockClear();
    const writes = jest.spyOn(mockStore, 'setJSON');
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Traveller 2' }));
    expect(await screen.findByLabelText('1 of 300 here')).toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: 'Traveller 2' })).toBeChecked();
    expect(redrawn()).toEqual(new Set(['Traveller 2']));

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
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Traveller 5' }));
    expect(await screen.findByLabelText('2 of 300 here')).toBeOnTheScreen();
    expect(redrawn()).toEqual(new Set(['Traveller 5']));
    expect(writes.mock.calls.map(([key]) => key)).toEqual([
      headcountMarkKey(fullPack.jobCardId, day, { stopId: stop, travellerId: 't_big_4' }),
    ]);
  });
  it('shows the states the specimen screen fakes, without saving or sending them', async () => {
    setFakes((previous) => ({ ...previous, headcount: 'allClear', refusedStop: 'refused' }));
    try {
      await renderHeadcount();
      expect(await screen.findByLabelText('All 3 here')).toBeOnTheScreen();
      expect(screen.getByText('Not synced to the office')).toBeOnTheScreen();
      expect(mockSync.enqueue).not.toHaveBeenCalled();
    } finally {
      setFakes(() => REAL);
    }
  });

  it('draws from the dark tokens alone in the dark', async () => {
    await renderHeadcount(darkTheme);
    expect(await screen.findByLabelText('0 of 3 here')).toBeOnTheScreen();
    expect(lightColoursDrawn()).toEqual([]);
    expect(faintWords(darkTheme)).toEqual([]);
  });
});
