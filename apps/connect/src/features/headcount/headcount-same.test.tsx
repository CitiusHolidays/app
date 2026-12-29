import type { KeyValueStore } from '@citius/data';
import { act, fireEvent, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { AccessibilityInfo, Dimensions } from 'react-native';

import Headcount from '@/app/headcount';
import type { FieldPush, SyncItem } from '@/features/field-sync/queue';
import { batches, commandCenter, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { buildTripPack, type TripPack } from '@/features/trip-pack/trip-pack';
import { AppStoreProvider } from '@/lib/app-store';
import { renderWithTheme } from '@/test/render';


jest.mock('expo-router', () => ({ router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn() }, Stack: { Screen: () => null }, useLocalSearchParams: () => ({}) }));
jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: { getItemSync: () => null, setItemSync: () => undefined } }));
let mockStore: KeyValueStore;
jest.mock('@/lib/storage/device-store', () => ({ openDeviceStore: async () => mockStore }));
const fullPack = buildTripPack({ batches, commandCenter, complete: true, savedAt: Date.now(), tourManagers, travellers });
let mockPack: TripPack = fullPack;
jest.mock('@/features/trips/trips-context', () => ({
  useTrips: () => ({ canRefresh: true, pack: mockPack, packStatus: { kind: 'ready', pack: mockPack }, refreshPack: async () => undefined, selected: { id: mockPack.jobCardId }, trips: [{ id: mockPack.jobCardId }], tripsComplete: true }),
}));
const mockSync = { discard: jest.fn(), enqueue: jest.fn(), items: [] as SyncItem[], retry: jest.fn() };
jest.mock('@/features/field-sync/field-sync-context', () => ({ useFieldSync: () => mockSync }));
jest.mock('@/features/gate/session', () => ({ useStaffSession: () => ({ gate: { kind: 'staff', offline: false }, online: true }) }));
jest.mock('@/features/expenses/outbox-context', () => ({ useOutbox: () => ({ items: [] }) }));

/**
 * With no screen reader on, the count is what it was before it learned to keep a reader's place: these
 * are runs of taps, scrolls and Undo as app head 122b2e5d answered them, one sum for each run of all
 * that was drawn, sent, felt and said, and when. A change that is meant to show records them again.
 */
const RECORDED = ['9b7e9a73', '2f6c53b2', 'bdcd21af', '08f619ca', '12a6b557', '33a9eec5', '23f686f1', '4488fc8a', '0112f86b', '9bb58cff', 'fe447192', '6f324ec4'];

const COACHES = { tb_1: 14, tb_2: 5 };

function dice(seed: number) {
  let at = seed;
  return (below: number) => {
    at = (at * 16807) % 2147483647;
    return at % below;
  };
}

/** A short sum of a text (FNV-1a). */
function sum(text: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, '0');
}

const asked = Dimensions.get('window');
beforeEach(() => {
  Dimensions.set({ window: { ...asked, fontScale: 1, height: 874, width: 402 } });
  const [someone] = fullPack.roster;
  mockPack = { ...fullPack, roster: Object.entries(COACHES).flatMap(([batchId, people]) => Array.from({ length: people }, (_, index) => ({ ...someone!, batchId, id: `${batchId}-${index}`, name: `${batchId === 'tb_1' ? 'Ann' : 'Ben'} ${String(index).padStart(2, '0')}` }))) };
});
afterEach(() => {
  jest.restoreAllMocks();
  Dimensions.set({ window: asked });
});

async function run(seed: number) {
  const roll = dice(seed * 7919);
  mockStore = jest.requireActual('@citius/data').createMemoryStore();
  mockSync.enqueue.mockReset();
  const felt = [jest.mocked(Haptics.selectionAsync), jest.mocked(Haptics.notificationAsync), jest.mocked(Haptics.impactAsync)];
  const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  const moved = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
  const view = await renderWithTheme(
    <AppStoreProvider fallback={null}>
      <Headcount />
    </AppStoreProvider>
  );
  await screen.findByRole('checkbox', { name: 'Ann 13' });
  for (const heard of [...felt, said, moved]) heard.mockClear();
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  const start = Date.now();
  const lines: string[] = [];
  const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
  const note = (what: string) => {
    const rows = screen.queryAllByRole('checkbox').map((row) => `${row.props.accessibilityLabel}${row.props.accessibilityState.checked ? '+' : ''}`);
    const buttons = screen.queryAllByRole('button').map((button) => button.props.accessibilityLabel).filter((label) => !/^Call /.test(label));
    const bar = screen.getByTestId('count-bar').children.flatMap((part) => (typeof part === 'object' ? [part.props.accessibilityLabel] : []));
    const sent = mockSync.enqueue.mock.calls.map(([push]) => (push as FieldPush & { kind: 'headcountStop' }).args.presentTravellerIds.join());
    lines.push(JSON.stringify([Date.now() - start, what, rows, buttons, bar, screen.queryByTestId('group-done') !== null, sent, felt.map((kind) => kind.mock.calls), said.mock.calls, moved.mock.calls.length]));
  };
  const touch = async (row: ReturnType<typeof screen.getByRole>, kind: 'touchEnd' | 'touchStart', touches: { identifier: number }[]) => {
    const hears = kind === 'touchStart' ? 'onTouchStart' : 'onTouchEnd';
    for (let node = row.parent; node; node = node.parent) if (node.props[hears]) await fireEvent(node, kind, { nativeEvent: { changedTouches: [{ identifier: 0 }], touches } });
  };
  const pace = 200 + roll(6000);
  try {
    for (let step = 0; step < 30; step += 1) {
      const move = roll(12);
      const rows = screen.queryAllByRole('checkbox');
      const undo = screen.queryByRole('button', { name: 'Undo' });
      if (move === 0) {
        await fireEvent(screen.getByTestId('people-list'), 'scrollBeginDrag');
        await fireEvent.scroll(screen.getByTestId('people-list'), { nativeEvent: { contentOffset: { x: 0, y: roll(300) }, contentSize: { height: 900, width: 200 }, layoutMeasurement: { height: 500, width: 200 } } });
        note('scroll');
      } else if (move === 1 && undo) {
        await fireEvent.press(undo);
        note('undo');
      } else if (move === 2) {
        const choices = screen.getAllByRole('radio');
        await fireEvent.press(choices[roll(choices.length)]!);
        note('coach');
      } else if (rows.length > 0) {
        const row = rows[roll(Math.min(rows.length, 6))]!;
        await touch(row, 'touchStart', [{ identifier: 0 }]);
        await pass(30 + roll(roll(6) === 0 ? 3000 : 100));
        if (roll(10) > 0) await fireEvent.press(row);
        await touch(row, 'touchEnd', []);
        note('tap');
      }
      // Looked at often enough to see when the rows go.
      const until = Date.now() + (roll(4) === 0 ? roll(7000) : pace);
      while (Date.now() < until) {
        await pass(Math.min(250, until - Date.now()));
        note('');
      }
    }
  } finally {
    jest.useRealTimers();
  }
  await view.unmount();
  return lines;
}

it.each(RECORDED.map((recorded, index) => [index + 1, recorded] as const))('answers run %i of taps, scrolls and Undo as it did before', async (seed, recorded) => {
  const lines = await run(seed);
  expect(lines.length).toBeGreaterThan(30);
  expect(sum(lines.join('\n'))).toBe(recorded);
});
