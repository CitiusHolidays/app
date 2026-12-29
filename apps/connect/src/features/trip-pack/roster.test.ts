import { batches, commandCenter, tourManagers, travellers } from './fixtures';
import { callingPill, departureLine, groupRoster, rosterMeta, type TripRosterItem, tripRosterItems, tripRosterItemType, tripRosterKey } from './roster';
import { buildTripPack, type RosterEntry } from './trip-pack';

const pack = buildTripPack({ batches, commandCenter, complete: true, savedAt: 0, tourManagers, travellers });

describe('roster groups', () => {
  it('groups travellers by batch in batch order and counts only those travelling', () => {
    const groups = groupRoster(pack);
    expect(groups.map((group) => [group.label, group.entries.map((entry) => entry.name), group.travelling])).toEqual([
      ['Bus 1', ['Asha Example', 'Zed Example'], 2],
      ['Bus 2', ['Bina Example', 'Chand Example'], 1],
    ]);
  });

  it('puts travellers without a known batch last, and drops empty batches', () => {
    const roster = [{ ...pack.roster[0]!, batchId: '', id: 'x' }];
    expect(groupRoster({ batches: pack.batches, roster })).toEqual([
      { departure: '', entries: roster, id: 'no-batch', label: 'No bus', travelling: 1 },
    ]);
  });

  it('names groups as the day plan and headcount do: one "Everyone" without batches, a number for a name that says nothing', () => {
    expect(groupRoster({ batches: [], roster: [{ ...pack.roster[0]!, batchId: '' }] })[0]!.label).toBe('Everyone');
    expect(groupRoster({ batches: pack.batches.map((batch) => ({ ...batch, label: 'Batch' })), roster: pack.roster }).map((group) => group.label)).toEqual(['Coach 1', 'Coach 2']);
  });

  it('shows calling status as a shape-coded pill', () => {
    expect(callingPill('Done')).toEqual({ kind: 'good', label: 'Called' });
    expect(callingPill('No response')).toEqual({ kind: 'attention', label: 'No response' });
    expect(callingPill('Pending')).toEqual({ kind: 'neutral', label: 'To call' });
    expect(callingPill('')).toEqual({ kind: 'neutral', label: 'To call' });
  });

  it('describes a traveller by guest type and document status', () => {
    const asha = pack.roster.find((entry) => entry.name === 'Asha Example')!;
    expect(rosterMeta(asha)).toBe('VIP · Visa approved · Passport received');
    const chand = pack.roster.find((entry) => entry.name === 'Chand Example')!;
    expect(rosterMeta(chand)).toMatch(/Not travelling$/);
  });

  it("gives each batch its departure window, and none for a pack saved before batch dates were kept", () => {
    expect(groupRoster(pack).map((group) => group.departure)).toEqual(['Travels 5 Nov – 10 Nov', 'Travels 6 Nov – 11 Nov']);
    expect(departureLine({ travelEndDate: '2026-11-05', travelStartDate: '2026-11-05' })).toBe('Travels 5 Nov');
    expect(departureLine({})).toBe('');
    expect(departureLine({ travelEndDate: '', travelStartDate: ' ' })).toBe('');
  });
});

describe('trip roster list', () => {
  const groups = groupRoster(pack);
  const noNote = () => null;

  it("opens each batch with a caption counting today's marks among those travelling, then its travellers", () => {
    const items = tripRosterItems(groups, new Set(['t_2', 't_4']), (group) => `note ${group.label}`);
    expect(items.map((item) => (item.kind === 'intro' ? 'intro' : item.kind === 'group' ? `${item.tally.label} ${item.tally.here}/${item.tally.total} lit ${item.meter?.lit} ${item.note}` : `${item.entry.name} ${item.here} ${item.first ? 'first' : ''}${item.last ? 'last' : ''}`))).toEqual([
      'intro',
      'Bus 1 1/2 lit 2 note Bus 1',
      'Asha Example true first',
      'Zed Example false last',
      // Chand is cancelled: a mark left from earlier does not count, and the row shows no mark.
      'Bus 2 0/1 lit 0 note Bus 2',
      'Bina Example false first',
      'Chand Example null last',
    ]);
  });

  it("draws no meter and nobody marked until today's headcount is read", () => {
    const items = tripRosterItems(groups, null, noNote);
    const captions = items.filter((item) => item.kind === 'group');
    expect(captions.map((item) => item.meter)).toEqual([null, null]);
    expect(items.flatMap((item) => (item.kind === 'traveller' ? [item.here] : []))).toEqual([false, false, false, null]);
  });

  it('never says all here over a roster that came down only in part', () => {
    const tones = (complete: boolean) => tripRosterItems(groups, new Set(['t_1', 't_2']), noNote, complete).flatMap((item) => (item.kind === 'group' ? [item.meter?.tone] : []));
    expect(tones(true)).toEqual(['all', 'none']);
    expect(tones(false)).toEqual(['some', 'none']);
  });

  it('draws no meter for a batch with nobody travelling', () => {
    const cancelled = groupRoster({ batches: pack.batches, roster: pack.roster.map((entry) => ({ ...entry, travelling: entry.batchId !== 'tb_2' })) });
    const caption = tripRosterItems(cancelled, new Set(), noNote).find((item) => item.kind === 'group' && item.group.id === 'tb_2');
    expect(caption).toMatchObject({ meter: null, tally: { here: 0, total: 0 } });
  });

  it('keeps 300 travellers in two buses as one flat list, with captions and rows as separate item types', () => {
    const roster: RosterEntry[] = Array.from({ length: 300 }, (_, index) => ({
      ...pack.roster[0]!,
      batchId: index < 150 ? 'tb_1' : 'tb_2',
      id: `p_${index}`,
      name: `Traveller ${index}`,
      travelling: true,
    }));
    const big = groupRoster({ batches: pack.batches, roster });
    const half = new Set(roster.filter((_, index) => index % 2 === 0).map((entry) => entry.id));
    const items: TripRosterItem[] = tripRosterItems(big, half, noNote);
    expect(items).toHaveLength(1 + 2 + 300);
    expect(new Set(items.map(tripRosterKey)).size).toBe(items.length);
    expect(items.filter((item) => tripRosterItemType(item) === 'group').map((item) => item.kind === 'group' && [item.tally.here, item.tally.total, item.meter?.lit])).toEqual([
      [75, 150, 2],
      [75, 150, 2],
    ]);
    expect(new Set(items.map(tripRosterItemType))).toEqual(new Set(['intro', 'group', 'traveller']));
  });
});
