import { headcountStopPush } from '@/features/field-sync/pushes';
import { enqueuePush } from '@/features/field-sync/queue';

import { canUndo, undoFor, undoMark } from './count-undo';
import { type HeadcountMark, newStop, startHeadcount, toggleMark, withMarks } from './headcount';

const NINE = new Date(2026, 11, 10, 9, 0).getTime();
const start = startHeadcount('jc_1', NINE);

/** A tap as the screen makes it: the mark, the record after it, and what Undo remembers. */
function tap(state = start, id = 't_1', at = NINE + 1000) {
  const mark = toggleMark(state, id, at);
  return { mark, state: withMarks(state, [mark]), undo: undoFor(state, mark) };
}

describe('undo of a mark', () => {
  it('writes "not here" for that traveller at that stop', () => {
    const { mark, state, undo } = tap();
    const back = undoMark(undo, state, NINE + 3000);
    expect(back).toEqual({ at: NINE + 3000, here: false, stopId: mark.stopId, travellerId: 't_1' });
    expect(withMarks(state, back ? [back] : []).stops.at(-1)?.present).toEqual([]);
  });

  it('is gone once the traveller was unmarked another way: it never toggles', () => {
    const { state, undo } = tap();
    const unmarked = tap(state, 't_1', NINE + 2000).state;
    expect(canUndo(undo, unmarked, NINE + 3000)).toBe(false);
    expect(undoMark(undo, unmarked, NINE + 3000)).toBeNull();
  });

  it('cannot be pressed twice', () => {
    const { state, undo } = tap();
    const back = undoMark(undo, state, NINE + 2000);
    if (!back) throw new Error('no undo');
    expect(undoMark(undo, withMarks(state, [back]), NINE + 2001)).toBeNull();
  });

  it('is gone after a new stop, also when the traveller is marked there too', () => {
    const { state, undo } = tap();
    const moved = newStop(state, 'Lunch', NINE + 5000);
    expect(undoMark(undo, moved, NINE + 6000)).toBeNull();
    expect(undoMark(undo, tap(moved, 't_1', NINE + 6000).state, NINE + 7000)).toBeNull();
  });

  it('is gone after midnight, before and after the record turns to the new day', () => {
    const late = new Date(2026, 11, 10, 23, 59, 58).getTime();
    const { state, undo } = tap(start, 't_1', late);
    expect(canUndo(undo, state, late + 1000)).toBe(true);
    expect(undoMark(undo, state, late + 3000)).toBeNull();
    // Even if the new day's stop had the same id and the same traveller marked.
    expect(undoMark(undo, { ...state, day: '2026-12-11' }, late + 3000)).toBeNull();
  });

  it('is gone on another trip', () => {
    const { state, undo } = tap();
    expect(undoMark(undo, { ...state, jobCardId: 'jc_2' }, NINE + 2000)).toBeNull();
  });

  it('leaves everyone else as they are', () => {
    const first = tap(start, 't_1', NINE + 1000);
    const second = tap(first.state, 't_2', NINE + 2000);
    const back = undoMark(first.undo, second.state, NINE + 3000);
    expect(withMarks(second.state, back ? [back] : []).stops.at(-1)?.present).toEqual(['t_2']);
  });

  it('takes back a mark taken off by mistake too', () => {
    const marked = tap().state;
    const { state, undo } = tap(marked, 't_1', NINE + 2000);
    expect(undoMark(undo, state, NINE + 3000)).toMatchObject({ here: true, travellerId: 't_1' });
  });

  it('has nothing to do without a mark', () => {
    expect(undoMark(null, start, NINE)).toBeNull();
  });
});

describe('undo offline', () => {
  const push = (state: typeof start) => {
    const stop = state.stops.at(-1);
    if (!stop) throw new Error('no stop');
    return headcountStopPush(state, stop);
  };
  const undone = (state: typeof start, mark: HeadcountMark | null) => push(withMarks(state, mark ? [mark] : []));

  it.each([
    ['', 2000],
    [' even when the clock was set back an hour', -3_600_000],
  ])('replaces the queued stop%s', (_, later) => {
    const { state, undo } = tap();
    const queued = enqueuePush([], push(state), 'staff_1', NINE + 1000);
    expect(queued[0]?.args).toMatchObject({ presentTravellerIds: ['t_1'] });
    const after = enqueuePush(queued, undone(state, undoMark(undo, state, NINE + 1000 + later)), 'staff_1', NINE + 3000);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ args: { presentTravellerIds: [] }, status: 'pending' });
    // The office keeps the latest, so the undo is later than the mark it takes back.
    expect(after[0]?.args.clientUpdatedAt).toBeGreaterThan(queued[0]?.args.clientUpdatedAt ?? 0);
  });
});
