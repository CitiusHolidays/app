import { captionsFit, layoutTicks, RUN_GAP, type TickLayout, tickFill, tickPer } from './tick-layout';

const ticks = (layout: TickLayout) => layout.runs.reduce((sum, run) => sum + run.ticks, 0);
/** The width the whole bar takes, from its runs. */
const barWidth = (layout: TickLayout) => layout.runs.reduce((sum, run) => sum + run.lead + run.width, 0);

describe('layoutTicks', () => {
  it('draws 300 travellers as 30 tall ticks, one per 10, split by bus as in mockup A', () => {
    const layout = layoutTicks([{ marked: 9, total: 160 }, { marked: 5, total: 140 }], 326);
    expect(layout.per).toBe(10);
    expect(ticks(layout)).toBe(30);
    expect(layout.runs.map((run) => run.ticks)).toEqual([16, 14]);
    // 5 pt ticks with clear space between, as the mockup's generator draws them.
    expect(layout.tick).toBe(5);
    expect(layout.gap).toBeGreaterThanOrEqual(5);
    expect(layout.runs.map((run) => run.lead)).toEqual([0, RUN_GAP]);
    expect(barWidth(layout)).toBeLessThanOrEqual(326);
  });

  it('gives a small group one tick per traveller, never spread wider apart than a ruler', () => {
    const layout = layoutTicks([{ marked: 6, total: 8 }, { marked: 3, total: 6 }], 320);
    expect(layout.per).toBe(1);
    expect(ticks(layout)).toBe(14);
    expect(layout.gap).toBeLessThanOrEqual(8);
    expect(barWidth(layout)).toBeLessThan(320);
  });

  it('keeps to the tick budget on a narrow bar', () => {
    expect(tickPer([{ marked: 0, total: 300 }], 160)).toBe(20);
    expect(ticks(layoutTicks([{ marked: 0, total: 300 }], 160))).toBeLessThanOrEqual(20);
  });

  it('skips empty buses but keeps each run tied to its group', () => {
    const layout = layoutTicks([{ marked: 0, total: 0 }, { marked: 9, total: 4 }], 320);
    expect(layout.runs).toHaveLength(1);
    expect(layout.runs[0]).toMatchObject({ group: 1, lead: 0, marked: 4, ticks: 4, total: 4 });
  });

  it('draws nothing before the bar is measured', () => {
    expect(layoutTicks([{ marked: 1, total: 4 }], 0).runs).toEqual([]);
  });
});

describe('tickFill', () => {
  it('fills each tick from the bottom by the share of its own travellers marked', () => {
    const run = { marked: 14, total: 25 };
    expect([0, 1, 2].map((index) => tickFill(run, 10, index))).toEqual([1, 0.4, 0]);
    // The last tick holds 5: all 5 marked fills it.
    expect(tickFill({ marked: 25, total: 25 }, 10, 2)).toBe(1);
  });

  it('is whole or empty at one traveller per tick', () => {
    expect([0, 1, 2].map((index) => tickFill({ marked: 2, total: 3 }, 1, index))).toEqual([1, 1, 0]);
  });
});

describe('captionsFit', () => {
  it("puts each bus's count under its own run for two or three wide runs only", () => {
    expect(captionsFit(layoutTicks([{ marked: 9, total: 160 }, { marked: 5, total: 140 }], 326))).toBe(true);
    expect(captionsFit(layoutTicks([{ marked: 9, total: 160 }], 326))).toBe(false);
    const four = Array.from({ length: 4 }, () => ({ marked: 0, total: 75 }));
    expect(captionsFit(layoutTicks(four, 326))).toBe(false);
    // A tiny second bus has no room for its words under it.
    expect(captionsFit(layoutTicks([{ marked: 0, total: 290 }, { marked: 0, total: 10 }], 326))).toBe(false);
  });
});
