import type { RosterEntry } from '@/features/trip-pack/trip-pack';

import { tapped } from './fixtures';
import {
  earlierStops,
  headcountAnswer,
  localDay,
  newStop,
  nobodyTravelling,
  startHeadcount,
  summarize,
  toggleMark,
  withMarks,
} from './headcount';

function entry(id: string, batchId: string, travelling = true): RosterEntry {
  return { batchId, batchLabel: batchId, callingStatus: '', guestType: 'Client', id, name: `Name ${id}`, passportStatus: '', phone: '', travelling, visaStatus: '' };
}

const roster = [entry('a', 'b1'), entry('b', 'b1'), entry('c', 'b2'), entry('d', 'b2', false)];
const MORNING = new Date(2026, 10, 6, 7, 0).getTime();

describe('headcount', () => {
  it('starts each day with one stop and nobody marked', () => {
    const state = startHeadcount('jc1', MORNING);
    expect(state.day).toBe('2026-11-06');
    expect(summarize(state, roster)).toMatchObject({ expected: 3, present: 0 });
  });

  it('counts only travelling people and lists who is missing', () => {
    let state = startHeadcount('jc1', MORNING);
    state = tapped(state, 'a');
    state = tapped(state, 'c');
    const summary = summarize(state, roster);
    expect(summary.present).toBe(2);
    expect(summary.missing.map((m) => m.id)).toEqual(['b']);
    expect(headcountAnswer(summary)).toBe('2 of 3 here');
  });

  it('untoggles a mark and ignores the cancelled traveller', () => {
    let state = startHeadcount('jc1', MORNING);
    state = tapped(state, 'a');
    state = tapped(state, 'a');
    state = tapped(state, 'd');
    expect(summarize(state, roster).present).toBe(0);
  });

  it('filters by travel batch', () => {
    const state = tapped(startHeadcount('jc1', MORNING), 'a');
    expect(summarize(state, roster, 'b1')).toMatchObject({ expected: 2, present: 1 });
    expect(headcountAnswer(summarize(state, roster, 'b2'))).toBe('0 of 1 here');
  });

  it('resets marks for a new stop and keeps the earlier stop', () => {
    let state = tapped(startHeadcount('jc1', MORNING), 'a');
    state = newStop(state, 'Temple car park', MORNING + 3_600_000);
    expect(state.stops).toHaveLength(2);
    expect(state.stops[0]?.present).toEqual(['a']);
    expect(summarize(state, roster)).toMatchObject({ present: 0, stopLabel: 'Temple car park' });
  });

  it("lists today's earlier stops newest first, each counted against the whole group", () => {
    let state = tapped(startHeadcount('jc1', MORNING), 'a');
    state = newStop(state, 'Temple car park', MORNING + 1);
    state = tapped(tapped(state, 'b'), 'c');
    state = newStop(state, '', MORNING + 2);
    expect(earlierStops(state, roster)).toEqual([
      { answer: '2 of 3 here', id: state.stops[1]?.id, label: 'Temple car park', startedAt: MORNING + 1 },
      { answer: '1 of 3 here', id: state.stops[0]?.id, label: 'Start of day', startedAt: MORNING },
    ]);
    expect(earlierStops(startHeadcount('jc1', MORNING), roster)).toEqual([]);
  });

  it('gives every stop an id of its own, also at the same moment and after the clock is set back', () => {
    let state = startHeadcount('jc1', MORNING);
    for (const at of [MORNING, MORNING, MORNING - 3_600_000, MORNING]) state = newStop(state, '', at);
    const ids = [...state.stops, ...startHeadcount('jc1', MORNING).stops].map((stop) => stop.id);
    expect(new Set(ids).size).toBe(6);
  });

  it('knows when nobody on the roster is travelling', () => {
    expect(nobodyTravelling(roster)).toBe(false);
    expect(nobodyTravelling([entry('d', 'b2', false)])).toBe(true);
    expect(nobodyTravelling([])).toBe(true);
  });

  it('says everyone is here when nobody is missing', () => {
    let state = startHeadcount('jc1', MORNING);
    for (const id of ['a', 'b', 'c']) state = tapped(state, id);
    expect(headcountAnswer(summarize(state, roster))).toBe('All 3 here');
  });

  it('never says everyone is here when the roster did not fully load', () => {
    let state = startHeadcount('jc1', MORNING);
    for (const id of ['a', 'b', 'c']) state = tapped(state, id);
    expect(headcountAnswer(summarize(state, roster), { complete: false })).toBe('3 of 3 here');
  });

  it('keys local days by the device calendar', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 59).getTime())).toBe('2026-01-05');
  });

  it('applies one mark per traveller over the record, in the order they were made', () => {
    const start = startHeadcount('jc1', MORNING);
    const taps = ['a', 'c', 'b', 'a', 'a'];
    const marks = new Map<string, ReturnType<typeof toggleMark>>();
    taps.forEach((id, index) => {
      const now = MORNING + index + 1;
      const mark = toggleMark(withMarks(start, marks.values()), id, now);
      marks.set(id, mark);
    });
    const folded = withMarks(start, marks.values());
    // Taken off and put back, a is last: the order is that of the latest marks.
    expect(folded.stops).toEqual([{ ...start.stops[0], present: ['c', 'b', 'a'], updatedAt: MORNING + taps.length }]);
  });

  it('moves the stop’s version forward with every tap, also after the phone’s clock was set back', () => {
    const start = startHeadcount('jc1', MORNING);
    const marks = new Map<string, ReturnType<typeof toggleMark>>();
    const versions = [start.stops[0]!.updatedAt!];
    // The clock goes back an hour after the first tap; then that same mark is taken off, and others follow.
    for (const [id, now] of [['a', MORNING + 1000], ['a', MORNING - 3_600_000], ['b', MORNING - 3_599_000], ['c', MORNING - 3_598_000]] as const) {
      marks.set(id, toggleMark(withMarks(start, marks.values()), id, now));
      versions.push(withMarks(start, marks.values()).stops[0]!.updatedAt!);
    }
    expect(versions).toEqual([...new Set(versions)].sort((left, right) => left - right));
    expect(withMarks(start, marks.values()).stops[0]?.present).toEqual(['b', 'c']);
  });

  it('keeps a mark on top of an earlier record, and leaves other stops and an unmarked record as they were', () => {
    const lunch = newStop(tapped(startHeadcount('jc1', MORNING), 'a', MORNING + 1), 'Lunch', MORNING + 2);
    const [morning, current] = lunch.stops;
    expect(withMarks(lunch, [])).toBe(lunch);
    const unmarked = withMarks(lunch, [{ at: MORNING + 3, here: false, stopId: morning?.id ?? '', travellerId: 'a' }]);
    expect(unmarked.stops[0]?.present).toEqual([]);
    expect(unmarked.stops[1]).toBe(current);
    // A mark older than the stop's last change never moves its version back.
    const late = withMarks(lunch, [{ at: MORNING, here: true, stopId: current?.id ?? '', travellerId: 'b' }]);
    expect(late.stops[1]).toMatchObject({ present: ['b'], updatedAt: MORNING + 2 });
  });
});
