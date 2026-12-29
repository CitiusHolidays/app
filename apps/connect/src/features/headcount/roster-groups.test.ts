import { busMeter, rosterCaption } from './roster-groups';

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

describe('rosterCaption', () => {
  it("reads as mockup A's one line: travellers, then how many are here", () => {
    const tally = { here: 9, label: 'B01', total: 160 };
    expect(rosterCaption(tally, busMeter(9, 160))).toBe('B01 · 160 travellers · 9 here');
    expect(rosterCaption({ ...tally, here: 160 }, busMeter(160, 160))).toBe('B01 · 160 travellers · all here');
    expect(rosterCaption({ ...tally, total: 1 }, null)).toBe('B01 · 1 traveller');
    expect(rosterCaption({ ...tally, total: 0 }, null)).toBe('B01 · Nobody travelling');
  });
});
