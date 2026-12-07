import { busGap, layoutTicks, TICK_LINE_GAP, type TickLayout } from './tick-layout';

const ticks = (layout: TickLayout) => layout.lines.flat().reduce((sum, run) => sum + run.count, 0);
/** The width a line takes, from its runs. */
const lineWidth = (layout: TickLayout, index: number) =>
  (layout.lines[index] ?? []).reduce((sum, run) => sum + run.lead + run.count * layout.tick + (run.count - 1) * layout.gap, 0);

describe('layoutTicks', () => {
  it('draws one wide tick per traveller on one line for a small group, marked first in each bus', () => {
    const layout = layoutTicks([{ marked: 6, total: 8 }, { marked: 3, total: 6 }], 320, 34);
    expect(layout.tick).toBe(5);
    expect(layout.lineHeight).toBe(34);
    expect(layout.lines).toEqual([
      [
        { count: 6, lead: 0, on: true },
        { count: 2, lead: 3, on: false },
        { count: 3, lead: busGap({ gap: 3, tick: 5 }), on: true },
        { count: 3, lead: 3, on: false },
      ],
    ]);
  });

  it('keeps ticks at a fixed width instead of stretching them across the card', () => {
    const layout = layoutTicks([{ marked: 1, total: 3 }], 320, 34);
    expect(lineWidth(layout, 0)).toBe(3 * 5 + 2 * 3);
  });

  it('takes thinner ticks before it wraps', () => {
    const layout = layoutTicks([{ marked: 10, total: 25 }, { marked: 0, total: 16 }], 320, 34);
    expect(layout.lines).toHaveLength(1);
    expect(layout.tick).toBeLessThan(5);
    expect(ticks(layout)).toBe(41);
  });

  it('wraps 300 travellers onto lines that share the height (6pt at least), and never past the width', () => {
    const layout = layoutTicks([{ marked: 120, total: 150 }, { marked: 0, total: 150 }], 320, 34);
    expect(ticks(layout)).toBe(300);
    expect(layout.lines.length).toBeGreaterThan(1);
    expect(layout.tick).toBe(3);
    // Lines share the height while they can; a very big group grows the bar rather than thin it to nothing.
    expect(layout.lineHeight).toBe(Math.max(6, Math.floor((34 - TICK_LINE_GAP * (layout.lines.length - 1)) / layout.lines.length)));
    layout.lines.forEach((_, index) => expect(lineWidth(layout, index)).toBeLessThanOrEqual(320));
    // Every line starts flush left.
    layout.lines.forEach((line) => expect(line[0]?.lead).toBe(0));
  });

  it('counts the marked ticks of each bus exactly, however it wraps', () => {
    const layout = layoutTicks([{ marked: 120, total: 150 }, { marked: 7, total: 150 }], 320, 34);
    const on = layout.lines.flat().filter((run) => run.on).reduce((sum, run) => sum + run.count, 0);
    expect(on).toBe(127);
  });

  it('skips empty buses and clamps a count past the total', () => {
    const layout = layoutTicks([{ marked: 0, total: 0 }, { marked: 9, total: 4 }], 320, 34);
    expect(layout.lines).toEqual([[{ count: 4, lead: 0, on: true }]]);
  });

  it('draws nothing before the bar is measured', () => {
    expect(layoutTicks([{ marked: 1, total: 4 }], 0, 34).lines).toEqual([]);
  });
});
