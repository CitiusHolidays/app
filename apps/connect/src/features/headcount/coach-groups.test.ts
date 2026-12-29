import { batches, commandCenter, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { buildTripPack, type RosterEntry } from '@/features/trip-pack/trip-pack';
import { namedGroups } from '@/features/trips/plan-groups-names';

import { coachGroups, nextGroup, openingGroup, peopleIn, tripSum } from './coach-groups';
import { summarize } from './headcount';

const pack = buildTripPack({ batches, commandCenter, complete: true, savedAt: 1, tourManagers, travellers });
const [someone] = pack.roster;
if (!someone) throw new Error('no traveller');
const person = (id: string, batchId: string, travelling = true): RosterEntry => ({ ...someone, batchId, batchLabel: '', id, travelling });
const line = (groups: ReturnType<typeof coachGroups>) => groups.map((group) => `${group.value} ${group.label} ${group.here}/${group.total} ${group.left}`);

describe('coachGroups', () => {
  it('lists every coach in the pack’s order, counting only people who travel', () => {
    expect(line(coachGroups(pack, new Set(['t_2', 't_4'])))).toEqual(['tb_1 Bus 1 1/2 1', 'tb_2 Bus 2 0/1 1']);
  });

  it('shows a coach missing from the saved list under its own name, never as "No bus"', () => {
    const gone = { ...person('b', 'tb_gone'), batchLabel: 'K07' };
    const trip = { ...pack, roster: [...pack.roster, person('a', ''), gone, person('c', 'tb_unnamed')] };
    expect(line(coachGroups(trip, new Set(['b'])))).toEqual(['tb_1 Bus 1 0/2 2', 'tb_2 Bus 2 0/1 1', 'tb_gone K07 1/1 0', 'tb_unnamed Coach 1 0/1 1', 'none No bus 0/1 1']);
    expect(peopleIn(trip, 'tb_gone').map((entry) => entry.id)).toEqual(['b']);
    expect(peopleIn(trip, 'none').map((entry) => entry.id)).toEqual(['a']);
    // Also when no batch came down at all.
    expect(line(coachGroups({ batches: [], roster: [gone, person('a', '')] }, new Set()))).toEqual(['tb_gone K07 0/1 1', 'none No bus 0/1 1']);
  });

  it('takes no coach from someone who cancelled and still has an old batch', () => {
    const cancelled = { ...person('x', 'tb_old', false), batchLabel: 'K09' };
    expect(line(coachGroups({ batches: [], roster: [cancelled, person('a', '')] }, new Set()))).toEqual(['everyone Everyone 0/1 1']);
    expect(peopleIn({ batches: [], roster: [cancelled, person('a', '')] }, 'everyone').map((entry) => entry.id)).toEqual(['a']);
    expect(line(coachGroups({ ...pack, roster: [...pack.roster, cancelled] }, new Set()))).toEqual(['tb_1 Bus 1 0/2 2', 'tb_2 Bus 2 0/1 1']);
  });

  it('numbers nameless coaches as Today and Trip do, also past a cancelled one', () => {
    const trip = { batches: [], roster: [person('x', 'tb_old', false), person('a', 'tb_new')] };
    const named = new Map(namedGroups(trip).map((group) => [group.id, group.name]));
    expect(coachGroups(trip, new Set()).map((group) => group.label)).toEqual([named.get('tb_new')]);
  });

  it('adds "No bus", last, for people without a batch', () => {
    const roster = [...pack.roster, person('a', ''), person('b', '')];
    expect(line(coachGroups({ ...pack, roster }, new Set(['b'])))).toEqual(['tb_1 Bus 1 0/2 2', 'tb_2 Bus 2 0/1 1', 'none No bus 1/2 1']);
    expect(peopleIn({ ...pack, roster }, 'none').map((entry) => entry.id)).toEqual(['a', 'b']);
  });

  it('leaves "No bus" out when the only people without one are not travelling', () => {
    expect(coachGroups({ ...pack, roster: [...pack.roster, person('a', '', false)] }, new Set()).map((group) => group.value)).toEqual(['tb_1', 'tb_2']);
  });

  it('tells coaches with the same name, or none, apart as Today does', () => {
    const same = [{ id: 'x', label: 'Batch' }, { id: 'y', label: 'K02' }, { id: 'z', label: 'Batch' }];
    expect(coachGroups({ batches: same, roster: [] }, new Set()).map((group) => group.label)).toEqual(['Coach 1', 'K02', 'Coach 2']);
  });

  it('keeps a coach nobody travels on', () => {
    const roster = [person('a', 'tb_1'), person('b', 'tb_2', false)];
    expect(line(coachGroups({ ...pack, roster }, new Set()))).toEqual(['tb_1 Bus 1 0/1 1', 'tb_2 Bus 2 0/0 0']);
  });

  it('is one "Everyone" group on a trip without batches', () => {
    const loose = { batches: [], roster: pack.roster.map((entry) => ({ ...entry, batchId: '' })) };
    expect(line(coachGroups(loose, new Set(['t_1'])))).toEqual(['everyone Everyone 1/3 2']);
    expect(peopleIn(loose, 'everyone')).toHaveLength(3);
  });

  it('puts every traveller in exactly one group, so the sums are always the trip total', () => {
    // Every mix of batches known and not, people with and without one, travelling or not, marked or not.
    let seed = 7;
    const roll = (below: number) => {
      seed = (seed * 16807) % 2147483647;
      return seed % below;
    };
    for (let round = 0; round < 300; round += 1) {
      const known = Array.from({ length: roll(4) }, (_, index) => ({ id: `tb_${index}`, label: `K0${index}` }));
      const ids = [...known.map((batch) => batch.id), '', 'tb_gone'];
      const roster = Array.from({ length: roll(40) }, (_, index) => person(`t_${index}`, ids[roll(ids.length)] ?? '', roll(5) > 0));
      const present = new Set(roster.filter(() => roll(2) === 0).map((entry) => entry.id));
      const trip = { batches: known, roster };
      const groups = coachGroups(trip, present);
      const whole = summarize({ day: '', jobCardId: '', stops: [{ id: 's', label: '', present: [...present], startedAt: 0 }] }, roster);
      expect(tripSum(groups)).toEqual({ here: whole.present, left: whole.missing.length, total: whole.expected });
      expect(groups.map((group) => peopleIn(trip, group.value).length)).toEqual(groups.map((group) => group.total));
    }
  });
});

describe('moving between groups', () => {
  const roster = [person('a', 'tb_1'), person('b', 'tb_2'), person('c', 'tb_2'), person('d', ''), person('e', '')];
  const groups = (...present: string[]) => coachGroups({ ...pack, roster }, new Set(present));

  it('opens on the coach asked for, also "No bus" and one that is done', () => {
    expect(openingGroup(groups('a'), 'tb_1')?.value).toBe('tb_1');
    expect(openingGroup(groups(), 'none')?.value).toBe('none');
  });

  it('opens on the first with someone to mark when none, or an unknown one, is asked for', () => {
    expect(openingGroup(groups('a'))?.value).toBe('tb_2');
    expect(openingGroup(groups('a'), 'tb_gone')?.value).toBe('tb_2');
    expect(openingGroup(groups('a', 'b', 'c', 'd', 'e'))?.value).toBe('tb_1');
  });

  it('goes on to the group with the most to mark, the earlier on a tie, and never to itself', () => {
    expect(nextGroup(groups('a'), 'tb_1')?.value).toBe('tb_2');
    expect(nextGroup(groups('a', 'b'), 'tb_1')?.value).toBe('none');
    expect(nextGroup(groups('a', 'd', 'e'), 'tb_2')).toBeNull();
  });
});
