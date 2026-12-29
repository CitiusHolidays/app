import { act, renderHook } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { AccessibilityInfo } from 'react-native';

import { batches, commandCenter, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { buildTripPack } from '@/features/trip-pack/trip-pack';

import { tapped } from './fixtures';
import { type HeadcountState, startHeadcount, withMarks } from './headcount';
import { type Aim, foldRows, type HeldRows } from './marked-fold';
import { useMarking } from './use-marking';

/** What the phones showed: the rows are drawn where they stay a few frames after they were asked to leave. */
const DRAWN_MS = 40;
/** Decided by the owner: this long after the rows have stopped, a finger may still be aimed at the old place. */
const GUARD_MS = 400;
const VIEWS = 6;

const base = buildTripPack({ batches, commandCenter, complete: true, savedAt: 0, tourManagers, travellers });

type Press = 'delivered' | 'dropped' | 'late';

/** A list of `count` names, `VIEWS` of them on the screen, each in a view that stays with its name and is used again once it leaves. */
async function screenOf(count: number) {
  const roster = Array.from({ length: count }, (_, index) => ({ ...base.roster[0]!, id: `p${index}`, name: `p${index}` }));
  const pack = { ...base, roster };
  let state: HeadcountState = startHeadcount(pack.jobCardId, Date.now());
  const present = () => new Set(state.stops.at(-1)?.present);
  const marks: string[] = [];
  /** When the rows last left, and what was drawn until then. */
  let left: { at: number; rows: string[] } | null = null;
  const rowsOf = (held: HeldRows, here: ReadonlySet<string>) => {
    const people = foldRows(roster, here, held, 'left').map(({ id }) => id);
    return people.length > 0 ? people.slice(0, VIEWS) : ['done'];
  };
  let held: HeldRows = new Map();
  const { rerender, result } = await renderHook(() =>
    useMarking({
      beforeMark: () => undefined,
      headcount: {
        toggle: (id) => {
          marks.push(id);
          state = tapped(state, id, Date.now());
          return state;
        },
        write: (make) => {
          const mark = make(state);
          if (mark) state = withMarks(state, [mark]);
          return mark ? state : null;
        },
      },
      leftOf: (here) => roster.filter(({ id }) => !here.has(id)).length,
      list: 'left',
      now: Date.now(),
      onRows: (next, _leaving, _keep, settled?: () => void) => {
        const [before, after] = [rowsOf(held, present()), rowsOf(next.held, next.present)];
        left = { at: Date.now(), rows: before };
        if (settled) setTimeout(settled, DRAWN_MS);
        return new Set(after.filter((id, index) => before[index] !== id));
      },
      pack,
      present: present(),
      send: () => undefined,
      state,
    })
  );
  held = result.current.held;
  const draw = async () => {
    await rerender(undefined);
    held = result.current.held;
  };
  const pass = async (ms: number) => {
    await act(async () => jest.advanceTimersByTime(ms));
    held = result.current.held;
  };
  const rows = () => rowsOf(result.current.held, present());
  return {
    left: () => left,
    marks,
    pass,
    refused: () => result.current.refused,
    rows,
    /** A finger on the row in this place. On Android the touch can be for the row's old drawing, and is heard for whoever its view is drawn for by now. */
    tap: async (place: number, press: Press, seen?: string) => {
      const row = rows()[place] ?? rows()[0]!;
      const id = seen !== undefined && rows().includes(seen) ? seen : row;
      let own: Aim | null = null;
      await act(async () => {
        own = result.current.down(id, true, null);
        result.current.touch(true);
      });
      await pass(30);
      const pressed = () =>
        act(async () => {
          const entry = roster.find((one) => one.id === id);
          if (entry) result.current.mark(entry, own);
          else if (result.current.meant(id, own)) marks.push(id);
        });
      if (press === 'delivered') await pressed();
      await act(async () => result.current.touch(false));
      if (press === 'late') {
        await pass(20);
        await pressed();
      }
      await draw();
      await pass(100);
      return id;
    },
  };
}

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const PLACES = [
  ['that did not move', 0, 12],
  ['that moved', 2, 12],
  ['that is new on the screen', VIEWS - 1, 12],
  ['of the done words', 0, 1],
] as const;
const CASES = PLACES.flatMap(([row, place, people]) => (['delivered', 'late', 'dropped'] as const).flatMap((press) => (['ios', 'android'] as const).map((system) => ({ people, place, press, row, system }))));

describe('a finger that lands as the marked rows leave', () => {
  it.each(CASES)('on a row $row, with the press $press, on $system: marks who it was aimed at, or nobody and says so once', async ({ people, place, press, system }) => {
    const buzz = jest.mocked(Haptics.notificationAsync);
    const spoken = jest.mocked(AccessibilityInfo.announceForAccessibility);
    // When the rows leave, by one run without a finger.
    const probe = await screenOf(people);
    const start = Date.now();
    await probe.tap(people > 1 ? 1 : 0, 'delivered');
    while (!probe.left()) await probe.pass(10);
    const leave = probe.left()!.at - start;
    const seen = { marked: 0, refused: 0, told: 0 };
    for (let landing = -100; landing <= 600; landing += 10) {
      const phone = await screenOf(people);
      const from = Date.now();
      await phone.tap(people > 1 ? 1 : 0, 'delivered');
      await phone.pass(from + leave + landing - Date.now());
      const gone = phone.left();
      // The eye is behind the hand: until the guard is over, the finger is aimed at what was drawn before.
      const guarded = gone !== null && landing < DRAWN_MS + GUARD_MS;
      const aimed = guarded ? (gone.rows[place] ?? 'nothing') : (phone.rows()[place] ?? 'nothing');
      const old = system === 'android' && gone !== null && landing < DRAWN_MS ? gone.rows[place] : undefined;
      phone.marks.length = 0;
      buzz.mockClear();
      spoken.mockClear();
      const on = await phone.tap(place, press, old);
      const where = `${landing} ms after they left`;
      const still = !guarded || (on === aimed && gone.rows.indexOf(on) === phone.rows().indexOf(on));
      if (still) {
        expect([where, ...phone.marks]).toEqual(press === 'dropped' ? [where] : [where, aimed]);
        // While others still move, a dropped press is told; at any other time it is not this screen's to know.
        const told = press === 'dropped' && gone !== null && landing < DRAWN_MS ? 1 : 0;
        if (press !== 'late') expect([where, buzz.mock.calls.length, spoken.mock.calls.length]).toEqual([where, told, told]);
        expect([where, phone.refused()]).toEqual([where, told === 1]);
        seen.marked += 1;
        seen.told += told;
      } else {
        expect([where, ...phone.marks]).toEqual([where]);
        expect([where, buzz.mock.calls]).toEqual([where, [[Haptics.NotificationFeedbackType.Warning]]]);
        expect([where, spoken.mock.calls.length, phone.refused()]).toEqual([where, 1, true]);
        seen.refused += 1;
      }
    }
    expect(seen.marked).toBeGreaterThan(20);
    if (place === 0 && people > 1 && press === 'dropped') expect(seen.told).toBeGreaterThan(2);
    if (place > 0 || people === 1) expect(seen.refused).toBeGreaterThan(40);
    else expect(seen.refused).toBe(0);
  });

  it('says nothing when a scroll takes the finger over, or for a finger beside the rows', async () => {
    const roster = ['Ann', 'Ben'].map((name) => ({ ...base.roster[0]!, id: name, name }));
    const state = startHeadcount(base.jobCardId, Date.now());
    const { result } = await renderHook(() =>
      useMarking({ beforeMark: () => undefined, headcount: { toggle: () => null, write: () => null }, leftOf: () => 2, list: 'left', now: Date.now(), onRows: () => new Set(), pack: { ...base, roster }, present: new Set(), send: () => undefined, state })
    );
    await act(async () => {
      // Another list was opened a moment ago.
      result.current.clearRows();
      result.current.down('Ann', true, null);
      result.current.dragged();
      result.current.touch(false);
      result.current.touch(true);
      result.current.touch(false);
    });
    expect(result.current.refused).toBe(false);
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
  });
});
