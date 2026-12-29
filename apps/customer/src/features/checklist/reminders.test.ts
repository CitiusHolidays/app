import type { ChecklistItem, TripDetail } from '@citius/backend/customer';

import { createI18n } from '@/i18n/create-i18n';
import { languageFor } from '@/i18n/languages';

import { checklistOf } from './model';
import { openRows, type Planned, plannedChanges, shownToClear, tripReminders } from './reminders';
import { newTick, tickKey, withTicks } from './ticks';
import { nextReminderText, plannedNotification, titleFor } from './words';

const now = new Date(2026, 11, 11, 9, 41).getTime();
const item = (id: string, dueDate: string | null, over: Partial<ChecklistItem> = {}): ChecklistItem => ({ dueDate, id, kind: 'traveller', note: null, state: 'todo', title: id, travellerId: 'me', updatedAt: null, ...over });
const trip = (checklist: ChecklistItem[] | undefined, travelEndDate = '2026-12-30') =>
  ({ checklist, trip: { destination: 'Japan', phase: 'upcoming', travelEndDate, travelStartDate: '2026-12-23', tripId: 't1' } }) as unknown as TripDetail;
const NONE = new Map();
const i18n = createI18n(languageFor('en')!);

describe('reminders', () => {
  it('come at 9:00 am the day before, one for everything due the same day', () => {
    const planned = tripReminders(trip([item('pack', '2026-12-13'), item('airport', '2026-12-22'), item('charge', '2026-12-13')]), NONE, now);
    expect(planned.map(({ at, rows }) => [new Date(at).toString().slice(0, 21), rows.map(({ id }) => id)])).toEqual([
      ['Sat Dec 12 2026 09:00', ['pack', 'charge']],
      ['Mon Dec 21 2026 09:00', ['airport']],
    ]);
    expect(nextReminderText(i18n, planned[0], [], new Date(2026, 11, 11).getTime())).toMatch(/^Next: tomorrow at 9:00 am\. pack, charge$/i);
  });

  it('are only for what the traveller still has to do, never for Citius, and never in the past', () => {
    const rows = [item('citius', '2026-12-13', { kind: 'citius' }), item('done', '2026-12-13', { state: 'done' }), item('not', '2026-12-13', { state: 'not_needed' }), item('tomorrow', '2026-12-12'), item('someday', null)];
    expect(tripReminders(trip(rows), NONE, now)).toEqual([]);
  });

  it('go once the row is ticked on this phone, the trip is over, or the list is gone', () => {
    const rows = [item('pack', '2026-12-13')];
    const tick = newTick('t1', rows[0]!, true, now);
    expect(tripReminders(trip(rows), new Map([[tickKey(tick), tick]]), now)).toEqual([]);
    expect(tripReminders(trip([item('pack', '2027-01-13')]), NONE, new Date(2026, 11, 31, 8).getTime())).toEqual([]);
    expect(tripReminders(trip(undefined), NONE, now)).toEqual([]);
    expect(tripReminders(null, NONE, now)).toEqual([]);
  });

  it('never come after the trip’s last day', () => {
    const rows = [item('lastDay', '2026-12-31'), item('after', '2027-01-01'), item('long', '2027-01-20')];
    expect(tripReminders(trip(rows), NONE, now).map(({ at }) => new Date(at).toString().slice(4, 21))).toEqual(['Dec 30 2026 09:00']);
  });

  it('once shown, stay while anything they name is still to do, and go when it is not', () => {
    const rows = [item('pack', '2026-12-12'), item('charge', '2026-12-12')];
    const shown = [{ id: 'n', rows: ['me:pack', 'me:charge'], tripId: 't1' }];
    const clear = (detail: TripDetail | null | undefined, at = now) => shownToClear(shown, new Map([['t1', openRows(detail, NONE, at)]]));
    const done = (row: ChecklistItem) => ({ ...row, state: 'done' as const });
    expect(clear(trip(rows))).toEqual([]);
    expect(clear(trip([done(rows[0]!), rows[1]!]))).toEqual([]);
    expect(clear(undefined)).toEqual([]);
    expect(clear(trip(rows.map(done)))).toEqual(['n']);
    expect(clear(trip(rows), new Date(2026, 11, 31, 8).getTime())).toEqual(['n']);
    expect(clear(null)).toEqual(['n']);
    // Turned off for this trip, though another still has them.
    expect(shownToClear(shown, new Map([['t2', new Set(['me:pack'])]]))).toEqual(['n']);
    expect(shownToClear(shown, new Map())).toEqual(['n']);
  });

  it('say whose a child’s row is unless the title has the name as a whole word', () => {
    const title = (fullName: string, words: string) => {
      const rows = withTicks('t1', [item('form', null, { title: words, travellerId: 'k' })], NONE);
      const { people } = checklistOf({ documents: [], me: null, minors: [{ consent: 'granted', fullName, travellerId: 'k' }] }, rows);
      return titleFor(i18n, rows[0]!, people);
    };
    expect(title('Om Rao', 'Complete the medical form')).toBe('Complete the medical form for Om');
    expect(title('Om Rao', 'Pack for om')).toBe('Pack for om');
    expect(title('Mira Rao', 'Pack Mira’s school ID')).toBe('Pack Mira’s school ID');
    expect(title('मीरा राव', 'मीरा का बैग')).toBe('मीरा का बैग');
  });

  it('move with their date, change with their words, and otherwise stay as the phone holds them', () => {
    const plan = (rows: ChecklistItem[]) => tripReminders(trip(rows), NONE, now).map((reminder) => plannedNotification(i18n, { destination: 'Japan', tripId: 't1' }, reminder, []));
    const held = plan([item('pack', '2026-12-13'), item('airport', '2026-12-22')]);
    expect(held[0]).toMatchObject({ body: 'pack', title: 'Japan: due tomorrow' });
    expect(plannedChanges(held, held)).toEqual({ add: [], remove: [] });
    const moved = plannedChanges(held, plan([item('pack', '2026-12-15'), item('airport', '2026-12-22')]));
    expect(moved.remove).toEqual([held[0]!.id]);
    expect(moved.add.map(({ at }) => new Date(at).getDate())).toEqual([14]);
    const joined = plannedChanges(held, plan([item('pack', '2026-12-13'), item('charge', '2026-12-13'), item('airport', '2026-12-22')]));
    expect([joined.remove, joined.add.map(({ body }) => body)]).toEqual([[held[0]!.id], ['pack, charge']]);
    expect(plannedChanges(held, []).remove).toHaveLength(2);
  });

  it('stay under the number iOS keeps, the soonest first', () => {
    const many = Array.from({ length: 80 }, (_, index): Planned => ({ at: 80 - index, body: '', id: String(index), rows: [], title: '', tripId: 't1' }));
    const { add } = plannedChanges([], many);
    expect([add.length, add[0]!.at, add.at(-1)!.at]).toEqual([60, 1, 60]);
  });
});
