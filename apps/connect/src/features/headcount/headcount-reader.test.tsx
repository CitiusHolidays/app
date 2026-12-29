import type { KeyValueStore } from '@citius/data';
import { act, fireEvent, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { AccessibilityInfo, AppState, Dimensions, Platform } from 'react-native';

import Headcount from '@/app/headcount';
import type { FieldPush, SyncItem } from '@/features/field-sync/queue';
import { batches, commandCenter, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { buildTripPack, type TripPack } from '@/features/trip-pack/trip-pack';
import { AppStoreProvider } from '@/lib/app-store';
import { renderWithTheme, withTheme } from '@/test/render';

import { DONE_WAIT_MS, FOLD_WAIT_MS } from './marked-fold';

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

/** Two coaches: Ann, Ben and Cy on Bus 1, Dee and Eve on Bus 2. */
const COACHES = { tb_1: ['Ann', 'Ben', 'Cy'], tb_2: ['Dee', 'Eve'] };
const person = (name: string) => screen.getByRole('checkbox', { name });
const names = () => screen.queryAllByRole('checkbox').map((row) => row.props.accessibilityLabel as string);
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const marked = () => {
  const push = mockSync.enqueue.mock.calls.at(-1)?.[0] as FieldPush | undefined;
  return push?.kind === 'headcountStop' ? push.args : undefined;
};
const LONG = FOLD_WAIT_MS * 4;

function dice(seed: number) {
  let at = seed;
  return (below: number) => {
    at = (at * 16807) % 2147483647;
    return at % below;
  };
}

describe.each(['ios', 'android'] as const)('a headcount with a screen reader on %s', (os) => {
  const asked = Dimensions.get('window');
  const system = Platform.OS;
  let announce: jest.SpyInstance;
  let focus: jest.SpyInstance;
  let turn: (on: boolean) => void;
  /** The app comes back to the front, which reads the time anew. */
  let toFront: () => void;
  /** What the reader was put on last. */
  const focused = () => (focus.mock.calls.at(-1)?.[0] as { props?: { accessibilityLabel?: string } } | undefined)?.props?.accessibilityLabel;

  beforeEach(() => {
    Platform.OS = os;
    Dimensions.set({ window: { ...asked, fontScale: 1, height: 874, width: 402 } });
    mockStore = jest.requireActual('@citius/data').createMemoryStore();
    const [someone] = fullPack.roster;
    mockPack = { ...fullPack, roster: Object.entries(COACHES).flatMap(([batchId, people]) => people.map((name) => ({ ...someone!, batchId, id: name, name }))) };
    mockSync.enqueue.mockReset();
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    // The preset mocks these already: each test counts from nothing.
    announce.mockClear();
    focus.mockClear();
    const fronts = new Set<(state: 'active') => void>();
    toFront = () => fronts.forEach((listener) => listener('active'));
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
      fronts.add(listener);
      return { remove: () => fronts.delete(listener) } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    const heard = new Set<(on: boolean) => void>();
    turn = (on) => heard.forEach((listener) => listener(on));
    jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation((event, listener) => {
      const hear = listener as (on: boolean) => void;
      if (event === 'screenReaderChanged') heard.add(hear);
      return { remove: () => heard.delete(hear) } as unknown as ReturnType<typeof AccessibilityInfo.addEventListener>;
    });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    Platform.OS = system;
    Dimensions.set({ window: asked });
  });

  /** The office's list comes in anew. */
  const refresh = async (view: { rerender: (next: ReactElement) => unknown }, roster: TripPack['roster']) => {
    mockPack = { ...mockPack, roster };
    await act(async () => view.rerender(withTheme(<AppStoreProvider fallback={null}><Headcount /></AppStoreProvider>)));
  };
  const someoneOn = (batchId: string, name: string) => ({ ...fullPack.roster[0]!, batchId, id: name, name });
  /** Every word on the screen that a reader can find or is told. */
  const heard = () => [...screen.queryAllByLabelText(/Everyone on/).map((view) => view.props.accessibilityLabel as string), ...screen.queryAllByText(/Everyone on/).map((view) => String(view.props.children))];
  /** What the reader was put on last is still on the screen. */
  const stands = () => {
    const label = focused();
    return label !== undefined && screen.queryAllByLabelText(label).length > 0;
  };

  /** Opens the count, then turns the clock by hand. */
  async function count(reading: boolean, run: (wait: (ms: number) => Promise<void>, view: Awaited<ReturnType<typeof renderWithTheme>>) => Promise<void>, first = 'Ann') {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(reading);
    const view = await renderWithTheme(
      <AppStoreProvider fallback={null}>
        <Headcount />
      </AppStoreProvider>
    );
    await screen.findByRole('checkbox', { name: first });
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    try {
      await run((ms) => act(async () => jest.advanceTimersByTime(ms)), view);
    } finally {
      jest.useRealTimers();
    }
    return view;
  }

  it('keeps marked rows in their place, as checked, and never moves the reader for a mark', async () => {
    await count(true, async (wait) => {
      for (const name of ['Ann', 'Cy']) {
        await fireEvent.press(person(name));
        await wait(LONG);
        expect(names()).toEqual(['Ann', 'Ben', 'Cy']);
        expect(person(name)).toBeChecked();
      }
      // At a pace where rows would leave with a tap, too.
      await fireEvent.press(person('Ben'));
      await wait(LONG);
      expect(names()).toEqual(['Ann', 'Ben', 'Cy']);
      expect(focus).not.toHaveBeenCalled();
      expect(marked()).toMatchObject({ presentTravellerIds: ['Ann', 'Cy', 'Ben'] });
    });
  });

  it('puts the reader on the person after Undo', async () => {
    await count(true, async (wait) => {
      await fireEvent.press(person('Ben'));
      await wait(LONG);
      await press('Undo');
      await wait(100);
      expect(focused()).toBe('Ben');
      expect(focus).toHaveBeenCalledTimes(1);
      expect(person('Ben')).not.toBeChecked();
      await wait(LONG);
      expect(focus).toHaveBeenCalledTimes(1);
      expect(names()).toEqual(['Ann', 'Ben', 'Cy']);
    });
  });

  describe('Undo in a long list, scrolled to its end', () => {
    const long = Array.from({ length: 60 }, (_, index) => `Ann ${String(index).padStart(2, '0')}`);
    const toEnd = () =>
      fireEvent.scroll(screen.getByTestId('people-list'), { nativeEvent: { contentOffset: { x: 0, y: 5400 }, contentSize: { height: 6300, width: 400 }, layoutMeasurement: { height: 900, width: 400 } } });

    it.each(['Ann 00', 'Ann 01', 'Ann 02'])('puts the reader on %s, who is no longer drawn', async (name) => {
      mockPack = { ...mockPack, roster: long.map((id) => someoneOn('tb_1', id)) };
      await count(true, async (wait) => {
        await fireEvent.press(person(name));
        await toEnd();
        await wait(LONG);
        expect(names()).not.toContain(name);
        await press('Undo');
        await wait(3000);
        expect(focus.mock.calls.map(([view]) => (view as { props: { accessibilityLabel?: string } }).props.accessibilityLabel)).toEqual([name]);
        expect(person(name)).not.toBeChecked();
      }, 'Ann 00');
    });
  });

  it('puts it on the count after Undo for someone on another coach', async () => {
    await count(true, async (wait) => {
      await fireEvent.press(person('Ben'));
      await fireEvent.press(screen.getByRole('radio', { name: 'Bus 2, 2 to mark' }));
      await wait(100);
      // The picker stays, so the reader stays on it.
      expect(focus).not.toHaveBeenCalled();
      await press('Undo');
      await wait(100);
      expect(focused()).toMatch(/^0 of 5 here/);
    });
  });

  it('says once that the coach is complete, before the count, and leads to the start of the next one', async () => {
    await count(true, async (wait) => {
      for (const name of ['Ann', 'Ben']) await fireEvent.press(person(name));
      announce.mockClear();
      await fireEvent.press(person('Cy'));
      await wait(LONG);
      const words = 'Everyone on Bus 1 is here. ';
      // Android speaks the bar's words as they change; the iPhone is told.
      expect(screen.getByLabelText(`${words}Cy is here. 3 of 5 here, 2 to mark`).props.accessibilityLiveRegion).toBe('polite');
      expect(announce.mock.calls).toEqual(os === 'ios' ? [[`${words}3 of 5 here`]] : []);
      // What comes next is under the names, which have stayed.
      expect(names()).toEqual(['Ann', 'Ben', 'Cy']);
      announce.mockClear();
      await press('Mark Bus 2');
      await wait(100);
      expect(names()).toEqual(['Dee', 'Eve']);
      expect(focused()).toBe('Dee');
      await fireEvent.press(person('Dee'));
      await wait(100);
      expect(announce.mock.calls).toEqual(os === 'ios' ? [['4 of 5 here']] : []);
      await fireEvent.press(person('Eve'));
      await wait(100);
      // The whole trip is said by the count itself.
      expect(announce.mock.calls.slice(1)).toEqual(os === 'ios' ? [['All 5 here']] : []);
      expect(screen.queryByLabelText(/^Everyone on/)).not.toBeOnTheScreen();
    });
  });

  it('starts at the top of the list that a link in the list opens', async () => {
    await count(true, async (wait) => {
      await fireEvent.press(person('Ann'));
      await fireEvent.press(screen.getByRole('radio', { name: 'Bus 2, 2 to mark' }));
      await fireEvent.press(screen.getByRole('radio', { name: 'Bus 1, 2 to mark' }));
      expect(names()).toEqual(['Ben', 'Cy']);
      await press('The other 1 is here');
      await wait(100);
      expect(focused()).toBe('2 to mark');
      await press('2 to mark');
      await wait(100);
      expect(focused()).toBe('Ben');
    });
  });

  it('starts at the next name to mark, or at the words that all are here, whenever marked rows do go', async () => {
    await count(true, async (wait) => {
      const find = async () => {
        await press('Find a name');
        await press('Close search');
        await wait(100);
      };
      await fireEvent.press(person('Ann'));
      await find();
      expect(names()).toEqual(['Ben', 'Cy']);
      expect(focused()).toBe('Ben');
      for (const name of ['Ben', 'Cy']) await fireEvent.press(person(name));
      const sent = mockSync.enqueue.mock.calls.length;
      await find();
      expect(names()).toEqual([]);
      expect(focused()).toBe('Everyone on Bus 1 is here');
      // Being put somewhere marks nobody.
      await wait(LONG);
      expect(mockSync.enqueue).toHaveBeenCalledTimes(sent);
      expect(marked()).toMatchObject({ presentTravellerIds: ['Ann', 'Ben', 'Cy'] });
      await fireEvent.press(screen.getByRole('button', { name: /^Start of day/ }));
      await press('Start new stop');
      await wait(100);
      expect(focused()).toBe('Ann');
      await press('Undo');
      await wait(100);
      expect(focused()).toBe('Everyone on Bus 1 is here');
    });
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('says that a coach is complete only while it is, whatever is marked, undone or changed in the roster (run %i)', async (seed) => {
    let said = 0;
    const roll = dice(seed * 104_729);
    await count(true, async (wait, shown) => {
      for (let step = 0; step < 30; step += 1) {
        announce.mockClear();
        const move = roll(10);
        const rows = screen.queryAllByRole('checkbox');
        const back = screen.queryByRole('button', { name: 'Undo' });
        const coaches = screen.queryAllByRole('radio');
        if (move < 5 && rows.length > 0) {
          const open = rows.filter((row) => row.props.accessibilityState.checked !== true);
          await fireEvent.press((open.length > 0 && roll(5) > 0 ? open : rows)[0]!);
        } else if (move === 5 && back) await fireEvent.press(back);
        else if (move === 6 && coaches.length > 0) await fireEvent.press(coaches[roll(coaches.length)]!);
        else if (move === 7) await refresh(shown, [...mockPack.roster, someoneOn(roll(2) === 0 ? 'tb_1' : 'tb_2', `New ${String(step).padStart(2, '0')}`)]);
        else if (move === 8 && mockPack.roster.length > 3) await refresh(shown, mockPack.roster.filter((_, index) => index !== roll(mockPack.roster.length)));
        else {
          const link = screen.queryByRole('button', { name: /is here$|are here$|^See the|to mark$/ });
          if (link) await fireEvent.press(link);
        }
        await wait(roll(2) === 0 ? 100 : roll(5000));
        const present = new Set(marked()?.presentTravellerIds);
        for (const words of [...heard(), ...announce.mock.calls.flat().map(String).filter((spoken) => /Everyone on/.test(spoken))]) {
          const coach = /Everyone on Bus 1/.test(words) ? 'tb_1' : 'tb_2';
          expect([words, mockPack.roster.filter(({ batchId, id }) => batchId === coach && !present.has(id)).map(({ id }) => id)]).toEqual([words, []]);
          said += 1;
        }
      }
    });
    expect(said).toBeGreaterThan(0);
  });

  it('takes the words back when someone is added to the coach, from the bar, the speech and under the names', async () => {
    await count(true, async (wait, view) => {
      for (const name of ['Ann', 'Ben', 'Cy']) await fireEvent.press(person(name));
      expect(heard().length).toBeGreaterThan(1);
      announce.mockClear();
      await refresh(view, [...mockPack.roster, someoneOn('tb_1', 'Fay')]);
      await wait(100);
      expect(heard()).toEqual([]);
      expect(announce.mock.calls).toEqual(os === 'ios' ? [['3 of 6 here']] : []);
      // The done words went by themselves, so the reader is put beside them.
      expect(stands()).toBe(true);
    });
  });

  it('lets one place speak the completion, and not again once a refusal has ended', async () => {
    await count(true, async (wait) => {
      for (const name of ['Ann', 'Ben', 'Cy']) await fireEvent.press(person(name));
      const live = () => {
        const found: string[] = [];
        for (const words of [...screen.queryAllByLabelText(/Everyone on/), ...screen.queryAllByText(/Everyone on/)]) {
          for (let node: typeof words | null = words; node; node = node.parent) if (node.props.accessibilityLiveRegion === 'polite') found.push(String(node.props.accessibilityLabel));
        }
        return found;
      };
      expect(live()).toEqual(['Everyone on Bus 1 is here. Cy is here. 3 of 5 here, 2 to mark']);
      // A list just opened refuses a finger; then the bar is as it was, without the words.
      await press('See the 3 marked');
      const row = person('Ann');
      for (const kind of ['touchStart', 'touchEnd'] as const) {
        for (let node = row.parent; node; node = node.parent) if (node.props[kind === 'touchStart' ? 'onTouchStart' : 'onTouchEnd']) await fireEvent(node, kind, { nativeEvent: { changedTouches: [{ identifier: 0 }], touches: kind === 'touchStart' ? [{ identifier: 0 }] : [] } });
      }
      expect(screen.getByLabelText(/^The list just moved/)).toBeOnTheScreen();
      await wait(5000);
      expect(screen.getByLabelText('Cy is here. 3 of 5 here, 2 to mark')).toBeOnTheScreen();
    });
  });

  describe('ends on something that is there', () => {
    const search = async (words: string) => {
      const field = screen.getAllByLabelText('Find a name').find((node) => node.props.onChangeText)!;
      await fireEvent.changeText(field, words);
    };
    const inSearch = async (words: string) => {
      await press('Find a name');
      await search(words);
    };
    const mark = (label: RegExp) => fireEvent.press(screen.getByRole('checkbox', { name: label }));
    type Way = [string, (wait: (ms: number) => Promise<void>, view: Awaited<ReturnType<typeof renderWithTheme>>) => Promise<unknown>];
    const ways: Way[] = [
      ['Undo in the list', async () => (await mark(/^Ben/), press('Undo'))],
      ['Undo for someone on another coach', async () => (await mark(/^Ben/), await fireEvent.press(screen.getByRole('radio', { name: /^Bus 2/ })), press('Undo'))],
      ['Undo in the marked list', async () => (await mark(/^Ben/), await fireEvent.press(screen.getByRole('radio', { name: /^Bus 2/ })), await fireEvent.press(screen.getByRole('radio', { name: /^Bus 1/ })), await press('The other 1 is here'), press('Undo'))],
      ['Undo in a search that shows them', async () => (await inSearch('Ann'), await mark(/^Ann/), press('Undo'))],
      ['Undo in a search for someone else', async () => (await inSearch('Ann'), await mark(/^Ann/), await search('Ben'), press('Undo'))],
      ['Undo in a search that finds nobody', async () => (await inSearch('Ann'), await mark(/^Ann/), await search('Zoe'), press('Undo'))],
      ['Undo in an empty search', async () => (await inSearch('Ann'), await mark(/^Ann/), await search(''), press('Undo'))],
      ['a search closed', async () => (await inSearch('Ann'), await mark(/^Ann/), press('Close search'))],
      ['a coach finished and the next opened', async () => (await mark(/^Ann/), await mark(/^Ben/), await mark(/^Cy/), press('Mark Bus 2'))],
      ['a new stop', async () => (await mark(/^Ann/), await fireEvent.press(screen.getByRole('button', { name: /^Start of day/ })), press('Start new stop'))],
      ['a new stop undone', async () => (await fireEvent.press(screen.getByRole('button', { name: /^Start of day/ })), await press('Start new stop'), press('Undo'))],
      ['someone taken off the roster', async (_, view) => refresh(view, mockPack.roster.filter(({ id }) => id !== 'Ben'))],
      ['the last in the list taken off the roster', async (_, view) => refresh(view, mockPack.roster.filter(({ id }) => id !== 'Cy'))],
      ['the whole coach taken off the roster', async (_, view) => refresh(view, mockPack.roster.filter(({ batchId }) => batchId !== 'tb_1'))],
      ['a search result taken off the roster', async (_, view) => (await inSearch('Ann'), refresh(view, mockPack.roster.filter(({ id }) => id !== 'Ann')))],
      ['the next day', async (wait) => (await mark(/^Ann/), await wait(3000), jest.setSystemTime(Date.now() + 86_400_000), act(async () => toFront()))],
    ];
    it.each(ways)('after %s', async (_, go) => {
      await count(true, async (wait, view) => {
        await go(wait, view);
        await wait(3000);
        await wait(3000);
        expect(focus).toHaveBeenCalled();
        expect([focused(), stands()]).toEqual([focused(), true]);
      });
    });

    it('keeps the bar in a search, also when a refusal in it ends', async () => {
      await count(true, async (wait) => {
        await inSearch('Ann');
        expect(screen.getByTestId('count-bar')).toBeOnTheScreen();
        await wait(10_000);
        expect(screen.getByTestId('count-bar')).toBeOnTheScreen();
      });
    });
  });

  it('still refuses, aloud, a finger on a name that had just moved', async () => {
    await count(true, async (wait) => {
      await fireEvent.press(person('Ann'));
      await fireEvent.press(screen.getByRole('radio', { name: 'Bus 2, 2 to mark' }));
      await fireEvent.press(screen.getByRole('radio', { name: 'Bus 1, 2 to mark' }));
      await wait(1000);
      // Ann comes back over Ben.
      await press('Undo');
      announce.mockClear();
      mockSync.enqueue.mockClear();
      const ben = person('Ben');
      const touch = async (kind: 'touchEnd' | 'touchStart', touches: { identifier: number }[]) => {
        const hears = kind === 'touchStart' ? 'onTouchStart' : 'onTouchEnd';
        for (let node = ben.parent; node; node = node.parent) if (node.props[hears]) await fireEvent(node, kind, { nativeEvent: { changedTouches: [{ identifier: 0 }], touches } });
      };
      await touch('touchStart', [{ identifier: 0 }]);
      await fireEvent.press(ben);
      await touch('touchEnd', []);
      expect(announce.mock.calls).toEqual([['The list just moved, so nobody was marked. Tap the name again.']]);
      expect(mockSync.enqueue).not.toHaveBeenCalled();
    });
  });

  it('changes no mark when it starts or stops in the middle of a count, whenever that is', async () => {
    for (let seed = 1; seed <= 6; seed += 1) {
      const roll = dice(seed);
      mockStore = jest.requireActual('@citius/data').createMemoryStore();
      mockSync.enqueue.mockReset();
      const here = new Set<string>();
      let on = false;
      const view = await count(on, async (wait) => {
        for (let step = 0; step < 25; step += 1) {
          if (roll(3) === 0) {
            on = !on;
            await act(async () => turn(on));
          }
          const open = screen.getByRole('radio', { name: /^Bus 1/ }).props.accessibilityState.checked === true ? COACHES.tb_1 : COACHES.tb_2;
          const left = open.filter((name) => !here.has(name));
          const name = left[roll(left.length + 1)];
          if (name) {
            await fireEvent.press(person(name));
            here.add(name);
            expect(new Set(marked()?.presentTravellerIds)).toEqual(here);
          } else if (roll(2) === 0) await fireEvent.press(screen.getByRole('radio', { name: open === COACHES.tb_1 ? /^Bus 2/ : /^Bus 1/ }));
          else {
            const back = screen.queryByRole('button', { name: 'Undo' });
            if (back) {
              await fireEvent.press(back);
              here.clear();
              for (const id of marked()?.presentTravellerIds ?? []) here.add(id);
            }
          }
          const sent = mockSync.enqueue.mock.calls.length;
          await wait(roll(FOLD_WAIT_MS * 1.5));
          expect(mockSync.enqueue).toHaveBeenCalledTimes(sent);
        }
      });
      await view.unmount();
    }
  });

  it('lets no row stick and loses no mark as the reader is turned on and off', async () => {
    await count(false, async (wait) => {
      await fireEvent.press(person('Ann'));
      await wait(1000);
      await act(async () => turn(true));
      await wait(LONG);
      expect(names()).toEqual(['Ann', 'Ben', 'Cy']);
      await fireEvent.press(person('Ben'));
      await act(async () => turn(false));
      await wait(LONG);
      expect(names()).toEqual(['Cy']);
      expect(marked()).toMatchObject({ presentTravellerIds: ['Ann', 'Ben'] });
      await fireEvent.press(person('Cy'));
      await act(async () => turn(true));
      await act(async () => turn(false));
      await wait(LONG);
      expect(names()).toEqual([]);
      expect(marked()).toMatchObject({ presentTravellerIds: ['Ann', 'Ben', 'Cy'] });
    });
  });

  it('changes nothing without one: the rows leave at their times, and nothing is moved or said anew', async () => {
    await count(false, async (wait) => {
      await fireEvent.press(person('Ann'));
      await wait(FOLD_WAIT_MS - 1);
      expect(names()).toEqual(['Ann', 'Ben', 'Cy']);
      await wait(1);
      expect(names()).toEqual(['Ben', 'Cy']);
      await press('Undo');
      await wait(FOLD_WAIT_MS);
      for (const name of ['Ann', 'Ben', 'Cy']) await fireEvent.press(person(name));
      expect(screen.getByLabelText('Cy is here. 3 of 5 here, 2 to mark')).toBeOnTheScreen();
      await wait(DONE_WAIT_MS - 1);
      expect(screen.queryByTestId('group-done')).not.toBeOnTheScreen();
      await wait(1);
      expect(screen.getByTestId('group-done')).toBeOnTheScreen();
      await press('Mark Bus 2');
      await wait(100);
      expect(focus).not.toHaveBeenCalled();
      expect(announce.mock.calls.flat().filter((words) => /Everyone/.test(words))).toEqual([]);
    });
  });
});
