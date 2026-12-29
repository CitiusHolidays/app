import { coachLength } from './coach-picture-layout';
import { barsRoom, coachBeside, coachWidth, PANEL_TOP, pickerGrid, rowHeight, titleStep } from './headcount-layout';

describe('where the coach goes', () => {
  const phone = { fontScale: 1, height: 874, width: 402 };
  it('stands beside the names from 390 wide, at normal text, with the height for it', () => {
    expect(coachBeside(phone)).toBe(true);
    expect(coachBeside({ ...phone, width: 390 })).toBe(true);
    expect(coachBeside({ ...phone, width: 389 })).toBe(false);
    expect(coachBeside({ ...phone, fontScale: 1.3 })).toBe(false);
    expect(coachBeside({ ...phone, height: 640 })).toBe(false);
  });

  it('always ends over the count under it', () => {
    for (let total = 1; total <= 42; total += 1) {
      for (let panel = 300; panel <= 700; panel += 25) {
        const width = coachWidth(total, panel, 100);
        expect(PANEL_TOP + coachLength(total, width)).toBeLessThanOrEqual(panel - 100);
        expect(width).toBeLessThanOrEqual(134);
      }
    }
    expect(coachWidth(42, 542, 95)).toBe(134);
    expect(barsRoom(400, 150).height).toBeLessThanOrEqual(250);
  });
});

describe('rows', () => {
  it('share the height while they are few, and keep a thumb’s room when they are many', () => {
    expect(rowHeight(540, 4)).toBe(104);
    expect(rowHeight(600, 7)).toBe(77);
    expect(rowHeight(540, 160)).toBe(60);
    expect(rowHeight(0, 4)).toBe(60);
  });
  it('fit with the link under them until they reach the least', () => {
    for (let rows = 1; rows < 40; rows += 1) {
      const height = rowHeight(540, rows);
      if (height > 60) expect(rows * height + 60).toBeLessThanOrEqual(540);
    }
  });
});

it('steps a long stop name down, never up, and starts at full size', () => {
  expect(titleStep(0, 200)).toBe(1);
  expect(titleStep(200, 200)).toBe(1);
  expect(titleStep(250, 200)).toBeCloseTo(22 / 28);
  expect(titleStep(900, 200)).toBeCloseTo(18 / 28);
});

it('lays the picker in rows of four, and lets it slide when a name would be cut', () => {
  expect(pickerGrid(3, 354, 90)).toEqual({ across: 3, down: 1, part: 118 });
  expect(pickerGrid(8, 354, 80)).toEqual({ across: 4, down: 2, part: 88.5 });
  expect(pickerGrid(8, 354, 90)).toBeNull();
  expect(pickerGrid(8, 0, 90)).toMatchObject({ across: 4 });
});
