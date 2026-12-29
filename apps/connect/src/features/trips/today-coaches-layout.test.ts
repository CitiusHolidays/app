import { coachLength } from '@/features/headcount/coach-picture-layout';

import { COACHES_PAD, groupCount, inRows, type PanelGroup, panelLayout } from './today-coaches-layout';

const coach = (total: number, index = 1): PanelGroup => ({ here: 0, kind: 'coach', name: `K0${index}`, total, value: `tb_${index}` });
const coaches = (count: number, total = 38) => Array.from({ length: count }, (_, index) => coach(total, index + 1));
/** The panel on a 402 and on a 360 wide phone. */
const WIDE = 362;
const NARROW = 320;

describe("the coaches on Today's panel", () => {
  it('lays one or two coaches on their side and stands three or more', () => {
    expect([1, 2, 3, 8].map((count) => panelLayout(coaches(count), WIDE, false).lying)).toEqual([true, true, false, false]);
  });

  it.each([WIDE, NARROW])('keeps every picture inside its place, a finger wide or more, on a panel of %i', (panel) => {
    for (let count = 1; count <= 12; count += 1) {
      for (const total of [6, 24, 42, 160]) {
        const groups = coaches(count, total);
        const { bars, lying, perRow, width } = panelLayout(groups, panel, false);
        const drawn = total > 42 ? bars(groups[0]!)!.width : lying ? coachLength(total, width(groups[0]!)) : width(groups[0]!);
        const cell = lying ? panel - 36 : (panel - COACHES_PAD * 2) / perRow;
        expect(cell).toBeGreaterThanOrEqual(44);
        expect(drawn).toBeLessThanOrEqual(cell + 0.01);
      }
    }
  });

  it('keeps eight coaches in one row on a wide phone, and in two rows of four on a narrow one', () => {
    expect(panelLayout(coaches(8), WIDE, false).perRow).toBe(8);
    expect(panelLayout(coaches(8), NARROW, false).perRow).toBe(4);
    expect(inRows(coaches(6), 4).map((row) => row.length)).toEqual([4, 2]);
  });

  it('makes a bar worth the same in every group on the panel', () => {
    const noBus: PanelGroup = { here: 0, kind: 'noBus', name: 'No bus', total: 6, value: 'none' };
    expect(panelLayout([coach(160), coach(140, 2)], WIDE, false).per).toBe(10);
    expect(panelLayout([coach(160), noBus], WIDE, false).per).toBe(10);
    expect(panelLayout([...coaches(3), noBus], WIDE, false).per).toBe(1);
  });

  it('draws a trip with no coaches as one row of bars as wide as the panel', () => {
    const everyone: PanelGroup = { here: 27, kind: 'everyone', name: 'Everyone', total: 34, value: 'everyone' };
    const layout = panelLayout([everyone], WIDE, false);
    expect(layout).toMatchObject({ lying: true, per: 1 });
    expect(layout.bars(everyone)).toEqual({ height: 64, width: WIDE - 36 });
  });

  it('lays every coach under its own words at large text', () => {
    expect(panelLayout(coaches(8), NARROW, true)).toMatchObject({ lying: true, many: false, perRow: 1 });
  });

  it('says all only of a whole list', () => {
    const full = { ...coach(42), here: 42 };
    expect([groupCount(full, true, false), groupCount(full, true, true), groupCount(full, false, false), groupCount(full, false, true)]).toEqual(['all here', 'all', '42 of 42', '42/42']);
    expect(groupCount({ ...coach(38), here: 31 }, true, true)).toBe('31/38');
  });
});
