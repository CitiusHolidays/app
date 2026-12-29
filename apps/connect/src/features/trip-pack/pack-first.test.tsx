import type { KeyValueStore } from '@citius/data';
import { act, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';

import Announce from '@/app/announce';
import Headcount from '@/app/headcount';
import { TripsProvider } from '@/features/trips/trips-context';
import { AppStoreProvider } from '@/lib/app-store';
import { renderWithTheme } from '@/test/render';

import { batches, commandCenter, tourManagers, travellers } from './fixtures';
import { buildTripPack } from './trip-pack';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({}),
  useNavigation: () => ({ setOptions: () => undefined }),
  usePreventRemove: () => () => undefined,
}));
jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: { getItemSync: () => null, setItemSync: () => undefined } }));
let mockStore: KeyValueStore;
jest.mock('@/lib/storage/device-store', () => ({ openDeviceStore: async () => mockStore }));
jest.mock('@/features/gate/session', () => {
  const staff = { name: 'T', roles: ['Tour Manager'], staffId: 'staff_1' };
  return { useStaff: () => staff, useStaffSession: () => ({ gate: { kind: 'staff', offline: false, staff }, online: true }) };
});
jest.mock('@/features/field-sync/field-sync-context', () => ({ useFieldSync: () => ({ discard: jest.fn(), enqueue: jest.fn(), items: [], retry: jest.fn() }) }));
jest.mock('@/features/expenses/outbox-context', () => ({ useOutbox: () => ({ items: [] }) }));
// A dead network that the phone has not noticed: nothing asked of the server is ever answered.
const mockConvex = { query: () => new Promise(() => undefined) };
jest.mock('convex/react', () => ({ useConvex: () => mockConvex }));

const trip = commandCenter.jobCard;
const PACK = `pack:${trip.id}`;
/** The trip runs from 5 to 10 Nov 2026; its pack is kept for 7 days more. */
const DURING = Date.parse('2026-11-07T06:00:00.000Z');
const LONG_AFTER = Date.parse('2026-11-23T06:00:00.000Z');

const PAGES = [
  { Page: Headcount, name: 'headcount', shows: () => screen.queryAllByRole('checkbox').length > 0 },
  { Page: Announce, name: 'announce', shows: () => screen.queryByLabelText('Message') !== null },
] as const;
const packFirst = () => screen.queryByText(/^Save the trip pack first/) !== null;

const appState: ((state: string) => void)[] = [];
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));
async function comeBack() {
  await act(async () => [...appState].forEach((listener) => listener('active')));
  await settle();
}

/** Opens a page on a phone that holds the trip, with its pack or without. The pack's reads go through `read`. */
async function open(Page: () => React.ReactNode, { read = (answer) => answer(), saved }: { read?: (answer: () => Promise<unknown>) => Promise<unknown>; saved: boolean }) {
  await mockStore.setJSON('trips:list', { complete: true, savedAt: DURING, scope: 'assigned', trips: [trip] });
  if (saved) await mockStore.setJSON(PACK, buildTripPack({ batches, commandCenter, complete: true, savedAt: DURING, tourManagers, travellers }));
  const getJSON = mockStore.getJSON.bind(mockStore);
  mockStore.getJSON = <T,>(key: string) => (key === PACK ? read(() => getJSON(key)) : getJSON(key)) as Promise<T | null>;
  await renderWithTheme(
    <AppStoreProvider fallback={null}>
      <TripsProvider>
        <Page />
      </TripsProvider>
    </AppStoreProvider>
  );
  await settle();
}

beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(DURING);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    const heard = listener as (state: string) => void;
    appState.push(heard);
    return { remove: () => void appState.splice(appState.indexOf(heard), 1) } as ReturnType<typeof AppState.addEventListener>;
  });
  mockStore = jest.requireActual('@citius/data').createMemoryStore();
});
afterEach(() => {
  jest.restoreAllMocks();
  appState.length = 0;
});

describe.each(PAGES)('"Save the trip pack first" on $name, on a dead network', ({ Page, shows }) => {
  it('is not said while the saved pack is being read', async () => {
    let answer = () => {};
    const reading = new Promise<void>((resolve) => (answer = resolve));
    await open(Page, { read: async (now) => reading.then(now), saved: true });
    expect({ packFirst: packFirst(), shows: shows() }).toEqual({ packFirst: false, shows: false });
    await act(async () => answer());
    await settle();
    expect({ packFirst: packFirst(), shows: shows() }).toEqual({ packFirst: false, shows: true });
  });

  it('is not said on coming back to the front, though the phone is slow to read the pack or cannot', async () => {
    let answers: 'at once' | 'never' | 'with an error' = 'at once';
    const read = async (now: () => Promise<unknown>) => {
      if (answers === 'never') return new Promise(() => undefined);
      if (answers === 'with an error') throw new Error('database is locked');
      return now();
    };
    await open(Page, { read, saved: true });
    for (answers of ['at once', 'never', 'with an error'] as const) {
      await comeBack();
      expect({ answers, packFirst: packFirst(), shows: shows() }).toEqual({ answers, packFirst: false, shows: true });
    }
  });

  it('is said when no pack is saved', async () => {
    await open(Page, { saved: false });
    expect({ packFirst: packFirst(), shows: shows() }).toEqual({ packFirst: true, shows: false });
  });

  it('is said on coming back once the pack has been deleted, 7 days after the trip', async () => {
    await open(Page, { saved: true });
    expect(shows()).toBe(true);
    jest.spyOn(Date, 'now').mockReturnValue(LONG_AFTER);
    await comeBack();
    expect(await mockStore.keys('pack:')).toEqual([]);
    expect({ packFirst: packFirst(), shows: shows() }).toEqual({ packFirst: true, shows: false });
  });
});
