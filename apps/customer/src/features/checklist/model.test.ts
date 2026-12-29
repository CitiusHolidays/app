import type { ChecklistItem, TripDetail } from '@citius/backend/customer';

import { canTick, checklistOf, type ChecklistRow, citiusStatus, dueOf, nextRows } from './model';

const today = new Date(2026, 11, 11).getTime();
const row = (over: Partial<ChecklistRow> = {}): ChecklistRow => ({ dueDate: null, id: 'pack', kind: 'traveller', note: null, state: 'todo', title: 'Pack', travellerId: 'me', tried: false, updatedAt: null, waiting: false, ...over });
const document = { fullName: 'Asha Rao', isMinor: false, passportStatus: 'Received', ticketStatus: null, travellerId: 'me', visaRequired: true, visaStatus: 'Awaiting' };
const party = { documents: [document], me: { fullName: 'Asha Rao', groupCode: null, travellerId: 'me' }, minors: [{ consent: 'granted', fullName: 'Mira Rao', travellerId: 'mira' }] } as unknown as TripDetail;

describe('the checklist', () => {
  it('lists each child under their own name, and keeps two people with the same item apart', () => {
    const { people, ready, total } = checklistOf(party, [row({ state: 'done' }), row({ id: 'visa', kind: 'citius', state: 'not_needed' }), row({ travellerId: 'mira' })]);
    expect(people.map(({ fullName, isChild, left, own, citius }) => [fullName, isChild, left, own.length, citius.length])).toEqual([
      ['Asha Rao', false, 0, 1, 1],
      ['Mira Rao', true, 1, 1, 0],
    ]);
    // Not needed counts as ready.
    expect([ready, total]).toEqual([2, 3]);
  });

  it('lets only the traveller’s own rows be ticked', () => {
    expect([canTick(row()), canTick(row({ state: 'done' })), canTick(row({ state: 'not_needed' })), canTick(row({ kind: 'citius' }))]).toEqual([true, true, false, false]);
  });

  it('says where a document stands in its own word, with the row’s state deciding the look', () => {
    const status = (over: Partial<ChecklistItem>, documents = [document]) => citiusStatus(row({ kind: 'citius', ...over }), documents);
    expect(status({ source: 'passport', state: 'done' })).toEqual({ kind: 'document', look: 'good', source: 'passport', word: 'Received' });
    expect(status({ source: 'visa' })).toEqual({ kind: 'document', look: 'neutral', source: 'visa', word: 'Awaiting' });
    expect(status({ source: 'visa' }, [{ ...document, visaStatus: 'Rejected' }])).toMatchObject({ look: 'danger' });
    // "Uploaded" is not "done" until Citius has the passport.
    expect(status({ source: 'passport' }, [{ ...document, passportStatus: 'Uploaded' }])).toMatchObject({ look: 'neutral', word: 'Uploaded' });
    expect(status({ source: 'ticket' })).toEqual({ kind: 'plain', look: 'neutral', word: 'notRecorded' });
    expect(status({ source: 'visa', state: 'not_needed' })).toEqual({ kind: 'notNeeded' });
    expect(status({ state: 'done' })).toMatchObject({ word: 'confirmed' });
    expect(status({ source: 'passport' }, [])).toMatchObject({ word: 'notConfirmed' });
  });

  it('counts due days on the calendar', () => {
    const kind = (dueDate: string | null, state: ChecklistItem['state'] = 'todo') => dueOf({ dueDate, state }, today);
    expect(kind('2026-12-09')).toMatchObject({ days: -2, kind: 'overdue' });
    expect(kind('2026-12-11')).toMatchObject({ days: 0, kind: 'soon' });
    expect(kind('2026-12-14')).toMatchObject({ days: 3, kind: 'soon' });
    expect(kind('2026-12-15')).toMatchObject({ kind: 'later' });
    expect([kind(null), kind('soon'), kind('2026-12-09', 'done')]).toEqual([null, null, null]);
  });

  it('leads the trip page with what to do next, and a Citius row only when it is late', () => {
    const rows = [
      row({ dueDate: '2026-12-22', id: 'airport' }),
      row({ id: 'someday' }),
      row({ dueDate: '2026-12-16', id: 'visa', kind: 'citius' }),
      row({ dueDate: '2026-12-13', id: 'pack' }),
      row({ dueDate: '2026-12-09', id: 'passport', kind: 'citius' }),
      row({ dueDate: '2026-12-01', id: 'done', state: 'done' }),
    ];
    expect(nextRows(rows, today).map(({ id }) => id)).toEqual(['passport', 'pack', 'airport']);
  });
});
