import { batches, commandCenter, tourManagers, travellers } from '@/features/trip-pack/fixtures';
import { buildTripPack, type RosterEntry } from '@/features/trip-pack/trip-pack';

import { answerRoom, type BusTally, busMeter, busTallies, captionCount, metaLine, metaRoom, NO_BUS, rosterCaption, rosterItems, tallyLine } from './roster-groups';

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

describe('rosterCaption', () => {
  it("reads as mockup A's one line: travellers, then how many are here", () => {
    const tally = { here: 9, label: 'B01', total: 160 };
    expect(rosterCaption(tally, busMeter(9, 160))).toBe('B01 · 160 travellers · 9 here');
    expect(rosterCaption({ ...tally, here: 160 }, busMeter(160, 160))).toBe('B01 · 160 travellers · all here');
    expect(rosterCaption({ ...tally, total: 1 }, null)).toBe('B01 · 1 traveller');
    expect(rosterCaption({ ...tally, total: 0 }, null)).toBe('B01 · Nobody travelling');
  });
});

describe('metaLine without the buses', () => {
  it('keeps only the time when each bus is counted under its own ticks', () => {
    const tallies = [
      { here: 1, id: 'a', label: 'B01', total: 2 },
      { here: 0, id: 'b', label: 'B02', total: 2 },
    ];
    expect(metaLine(tallies, new Date(2026, 11, 8, 6, 2).getTime(), { buses: false })).toBe('Updated 06:02');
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

const UPDATED = new Date(2026, 11, 8, 6, 2).getTime();

/**
 * Whether `line` takes no more room than `room` on a phone: word for word, the same characters with
 * figures left out, and no more figures. Figures are tabular, so each word is no wider than the
 * room's, and the line wraps at the same places or fewer. No line takes none.
 */
function fitsIn(line: string, room: string) {
  if (line === '') return true;
  const words = line.split(' ');
  const roomWords = room.split(' ');
  return (
    words.length <= roomWords.length &&
    words.every((word, index) => {
      const held = roomWords[index] ?? '';
      return word.replace(/\d/g, '') === held.replace(/\d/g, '') && word.length <= held.length;
    })
  );
}

/** Every state a stop's tallies can take: each bus from nobody to all of it. */
function everyState(totals: readonly { label: string; total: number }[]): BusTally[][] {
  return totals.reduce<BusTally[][]>(
    (states, bus, index) =>
      states.flatMap((state) => Array.from({ length: bus.total + 1 }, (_, here) => [...state, { here, id: `b${index}`, label: bus.label, total: bus.total }])),
    [[]]
  );
}

describe('metaLine', () => {
  it('reads each bus and then when the stop last changed', () => {
    const tallies = [
      { here: 6, id: 'b1', label: 'B01', total: 8 },
      { here: 3, id: 'b2', label: 'B02', total: 6 },
    ];
    expect(metaLine(tallies, UPDATED)).toBe('B01 6/8 · B02 3/6 · Updated 06:02');
  });

  it('leaves out the bus count with one bus, and the time before anyone is marked or with none known', () => {
    expect(metaLine([{ here: 4, id: 'b1', label: 'B01', total: 9 }], UPDATED)).toBe('Updated 06:02');
    expect(metaLine([{ here: 0, id: 'b1', label: 'B01', total: 9 }], UPDATED)).toBe('');
    expect(metaLine([{ here: 4, id: 'b1', label: 'B01', total: 9 }])).toBe('');
    expect(metaLine([{ here: 4, id: 'b1', label: 'Bus 1', total: 9 }, { here: 0, id: 'b2', label: 'Bus 2', total: 12 }])).toBe('Bus 1 4/9 · Bus 2 0/12');
  });
});

describe('metaRoom', () => {
  it('is the line with every bus full and a time', () => {
    const room = metaRoom([{ here: 0, id: 'b1', label: 'B01', total: 160 }, { here: 3, id: 'b2', label: 'B02', total: 140 }]);
    expect(room.replace(/\d{2}:\d{2}$/, 'HH:MM')).toBe('B01 160/160 · B02 140/140 · Updated HH:MM');
  });

  it.each([
    ['one bus', [{ label: 'B01', total: 12 }]],
    ['buses of different sizes', [{ label: 'B01', total: 9 }, { label: 'B02', total: 12 }]],
    ['names of different lengths', [{ label: 'Bus 1', total: 11 }, { label: 'Travelling without a bus', total: 3 }, { label: 'B3', total: 100 }]],
  ])('holds every state of the line, with %s, and is one of them', (_, totals) => {
    const states = everyState(totals);
    const room = metaRoom(states[0]!);
    for (const tallies of states) {
      // The same room whatever the count, so the card never resizes.
      expect(metaRoom(tallies)).toBe(room);
      for (const updatedAt of [undefined, UPDATED, new Date(2026, 11, 8, 23, 59).getTime()]) {
        const line = metaLine(tallies, updatedAt);
        if (!fitsIn(line, room)) throw new Error(`"${line}" outgrows "${room}"`);
      }
    }
    // Reached, not padded: everyone marked, at a time, is the room exactly but for the figures.
    const full = states.at(-1)!;
    expect(metaLine(full, UPDATED).replace(/\d/g, '0')).toBe(room.replace(/\d/g, '0'));
  });
});

describe('answerRoom', () => {
  it.each([1, 9, 10, 14, 99, 100, 101, 300, 1000])('holds every count up to %i, the total included', (total) => {
    const room = answerRoom(total);
    expect(room.words).toBe(`of ${total} here`);
    expect(room.figures).toMatch(/^0+$/);
    // The total too: a roster that came down only in part says "1000 of 1000 here", never "All".
    const widest = Math.max(...Array.from({ length: total + 1 }, (_, here) => String(here).length));
    expect(room.figures).toHaveLength(widest);
  });
});
