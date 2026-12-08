import { batches, commandCenter, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { buildTripPack, type RosterEntry } from '@/features/trip-pack/trip-pack';

import { busMeter, busTallies, captionCount, NO_BUS, rosterItems, tallyLine } from './roster-groups';

const pack = buildTripPack({ batches, commandCenter, complete: true, savedAt: 1, tourManagers, travellers });
const travelling = pack.roster.filter((entry) => entry.travelling);

describe('busTallies', () => {
  it('counts each bus in the pack’s order, leaving out people who are not travelling', () => {
    expect(busTallies(pack, new Set(['t_2']))).toEqual([
      { here: 1, id: 'tb_1', label: 'Bus 1', total: 2 },
      { here: 0, id: 'tb_2', label: 'Bus 2', total: 1 },
    ]);
  });

  it('narrows to one bus', () => {
    expect(busTallies(pack, new Set(['t_3']), 'tb_2')).toEqual([{ here: 1, id: 'tb_2', label: 'Bus 2', total: 1 }]);
  });

  it('puts travellers without a known bus together, last', () => {
    const loose: RosterEntry = { ...travelling[0]!, batchId: '', batchLabel: '', id: 't_loose' };
    const tallies = busTallies({ ...pack, roster: [...pack.roster, loose] }, new Set(['t_loose']));
    expect(tallies.at(-1)).toEqual({ here: 1, id: '', label: NO_BUS, total: 1 });
  });

  it('reads as one line under the count', () => {
    expect(tallyLine(busTallies(pack, new Set(['t_1', 't_2'])))).toBe('Bus 1 2/2 · Bus 2 0/1');
  });
});

describe('busMeter', () => {
  it.each([
    [0, 8, { lit: 0, tone: 'none' }],
    [1, 8, { lit: 1, tone: 'some' }],
    [3, 8, { lit: 1, tone: 'some' }],
    [4, 8, { lit: 2, tone: 'some' }],
    [7, 8, { lit: 2, tone: 'some' }],
    [8, 8, { lit: 3, tone: 'all' }],
    [0, 0, { lit: 0, tone: 'none' }],
  ])('%i of %i here lights %o', (here, total, meter) => {
    expect(busMeter(here, total)).toEqual(meter);
  });
});

describe('rosterItems', () => {
  const tallies = busTallies(pack, new Set(['t_2']));

  it('opens each bus with its caption and marks where each card starts and ends', () => {
    const items = rosterItems(travelling, tallies, true);
    expect(items.map((item) => (item.kind === 'bus' ? `[${item.tally.label} ${item.meter.lit}]` : `${item.entry.name}${item.first ? ' first' : ''}${item.last ? ' last' : ''}`))).toEqual([
      '[Bus 1 2]',
      'Asha Example first',
      'Zed Example last',
      '[Bus 2 0]',
      'Bina Example first last',
    ]);
  });

  it('is one card with no captions when not grouped', () => {
    const items = rosterItems(travelling, tallies, false);
    expect(items.every((item) => item.kind === 'person')).toBe(true);
    expect(items.map((item) => item.kind === 'person' && [item.first, item.last])).toEqual([
      [true, false],
      [false, false],
      [false, true],
    ]);
  });

  it('draws no captions when nobody is on a named bus', () => {
    const loose = travelling.map((entry) => ({ ...entry, batchId: '' }));
    expect(rosterItems(loose, busTallies({ batches: [], roster: loose }, new Set()), true).some((item) => item.kind === 'bus')).toBe(false);
  });

  it('keeps each traveller’s own entry, so an unchanged row keeps its props', () => {
    const items = rosterItems(travelling, tallies, true);
    const asha = items.find((item) => item.kind === 'person' && item.entry.id === 't_2');
    expect(asha?.kind === 'person' && asha.entry).toBe(travelling.find((entry) => entry.id === 't_2'));
  });
});

describe('captionCount', () => {
  it('says the count in words beside the meter, how many travel without one, and nobody for an empty bus', () => {
    expect(captionCount({ here: 75, total: 150 }, busMeter(75, 150))).toBe('75 of 150 here');
    expect(captionCount({ here: 150, total: 150 }, busMeter(150, 150))).toBe('All 150 here');
    expect(captionCount({ here: 0, total: 150 }, null)).toBe('150 travelling');
    expect(captionCount({ here: 0, total: 0 }, null)).toBe('Nobody travelling');
  });
});
