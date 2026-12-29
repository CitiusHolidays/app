import type { RosterEntry } from '@/features/trip-pack/trip-pack';

import { coachGroups } from './coach-groups';
import { type ListRow, listRows, type ListView } from './list-rows';

const entry = (id: string): RosterEntry => ({ batchId: 'k1', batchLabel: 'K01', callingStatus: '', guestType: '', id, name: id, passportStatus: '', phone: '', travelling: true, visaStatus: '' });
const batch = { id: 'k1', label: 'K01' } as ListView['pack']['batches'][number];
const pack = { batches: [batch], complete: true, roster: ['Ann', 'Ben', 'Cy', 'Dee'].map(entry) };
function view(present: string[], more: Partial<ListView> = {}): ListView {
  const here = new Set(present);
  const groups = coachGroups(more.pack ?? pack, here);
  return { current: groups[0]!, groups, held: new Map(), list: 'left', online: true, opened: here, pack, present: here, query: '', stop: 'Lobby', ...more };
}
const keys = (rows: ListRow[]) => rows.map((row) => row.key);

describe('the rows of the list', () => {
  it('holds everyone to mark, then the link to those here', () => {
    expect(keys(listRows(view(['Ann'])))).toEqual(['Ben', 'Cy', 'Dee', 'marked']);
    expect(keys(listRows(view([])))).toEqual(['Ann', 'Ben', 'Cy', 'Dee']);
  });
  it('does not count a row still on screen among the others', () => {
    const rows = listRows(view(['Ann', 'Ben'], { held: new Map([['Ben', false]]) }));
    expect(keys(rows)).toEqual(['Ben', 'Cy', 'Dee', 'marked']);
    expect(rows.at(-1)).toMatchObject({ text: 'The other 1 is here' });
  });
  it('puts words in the names’ place once the last row has gone', () => {
    expect(keys(listRows(view(['Ann', 'Ben', 'Cy', 'Dee'], { held: new Map([['Dee', false]]) })))).toEqual(['Dee', 'marked']);
    expect(listRows(view(['Ann', 'Ben', 'Cy', 'Dee']))).toMatchObject([{ done: { title: 'Everyone is here' }, kind: 'done' }]);
  });
  it('leads back from the people marked here', () => {
    expect(listRows(view(['Ann'], { list: 'marked' }))).toMatchObject([{ kind: 'back', text: '3 to mark' }, { key: 'Ann' }]);
  });
  describe('a child and the adult it is with', () => {
    const child = (id: string, ...withIds: string[]): RosterEntry => ({ ...entry(id), guardians: withIds.map((guardian) => ({ fullName: guardian, id: guardian })), isMinor: true });
    const family = { ...pack, roster: [child('Abe', 'Dee'), entry('Ann'), entry('Ben'), child('Cy', 'Ann'), entry('Dee'), child('Eve', 'Ann', 'Dee')] };
    const left = (present: string[], more: Partial<ListView> = {}) => keys(listRows(view(present, { pack: family, ...more }))).filter((key) => key !== 'marked');

    it('stand together, the child right under, several by name', () => {
      expect(left([])).toEqual(['Ann', 'Cy', 'Eve', 'Ben', 'Dee', 'Abe']);
      expect(keys(listRows(view(['Ann', 'Ben', 'Cy'], { list: 'marked', pack: family })))).toEqual(['back', 'Ann', 'Cy', 'Ben']);
    });
    it('do not when the adult was marked before the list was opened: the child is in its place by name', () => {
      // Eve is with Dee as well, who is still in the list.
      expect(left(['Ann'])).toEqual(['Ben', 'Cy', 'Dee', 'Abe', 'Eve']);
      expect(left(['Ann', 'Dee'])).toEqual(['Abe', 'Ben', 'Cy', 'Eve']);
    });
    it('do not when the adult is on another coach', () => {
      const apart = { ...family, batches: [batch, { ...batch, id: 'k2', label: 'K02' }], roster: family.roster.map((one) => (one.id === 'Ann' ? { ...one, batchId: 'k2' } : one)) };
      expect(left([], { pack: apart })).toEqual(['Ben', 'Cy', 'Dee', 'Abe', 'Eve']);
    });
    it('keep the order the list was opened in when the adult is marked, also once that row has gone', () => {
      const opened = new Set<string>();
      expect(left(['Ann'], { held: new Map([['Ann', false]]), opened })).toEqual(['Ann', 'Cy', 'Eve', 'Ben', 'Dee', 'Abe']);
      expect(left(['Ann'], { opened })).toEqual(['Cy', 'Eve', 'Ben', 'Dee', 'Abe']);
    });
    it('leave a name search in its own order', () => {
      const all = { ...family, roster: family.roster.map((one) => ({ ...one, name: `${one.id} Rao` })) };
      expect(left([], { list: 'search', pack: all, query: 'rao' })).toEqual(['Abe', 'Ann', 'Ben', 'Cy', 'Dee', 'Eve']);
    });
  });
  it('is empty until a name is typed', () => {
    expect(listRows(view([], { list: 'search', query: ' ' }))).toEqual([]);
    expect(keys(listRows(view([], { list: 'search', query: 'be' })))).toEqual(['Ben']);
    expect(listRows(view([], { list: 'search', query: 'zz' }))).toMatchObject([{ kind: 'noMatch' }]);
  });
  it('says that the one person with the typed name is not travelling, over the people found another way', () => {
    const named = (name: string, travelling = true) => ({ ...entry(name), name, travelling });
    const search = (roster: RosterEntry[], query = 'raman') => listRows(view([], { list: 'search', pack: { ...pack, roster }, query }));
    const rama = named('Rama Nair');
    const cancelled = named('Raman Iyer', false);
    expect(search([rama, cancelled])).toMatchObject([{ kind: 'noMatch', text: 'Raman Iyer is not travelling.', title: 'Not travelling' }, { key: 'Rama Nair', kind: 'person' }]);
    // Another Raman is travelling, or nobody with that name was on the trip: only the people.
    expect(keys(search([rama, cancelled, named('Raman Shah')]))).toEqual(['Raman Shah', 'Rama Nair']);
    expect(keys(search([rama]))).toEqual(['Rama Nair']);
    expect(keys(search([rama, cancelled], 'rama'))).toEqual(['Rama Nair']);
  });
});
