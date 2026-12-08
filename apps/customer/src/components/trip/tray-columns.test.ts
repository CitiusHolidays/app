import { cellWidth, trayColumns } from './tray-columns';

describe('the trip action tray (C-M4, C-M7)', () => {
  it('keeps every button in one row while the widest label fits its button', () => {
    expect(trayColumns(4, 358, 60)).toBe(4);
  });

  it('goes to two rows of two, not a clipped "Upd…", when a label is wider than a quarter of the tray', () => {
    // ~316 dp Android at the default size: "Updates" no longer fits a quarter of the tray.
    const quarter = cellWidth(300, 4);
    expect(trayColumns(4, 300, quarter)).toBe(2);
  });

  it('stacks one button to a row at the largest text sizes', () => {
    expect(trayColumns(4, 300, cellWidth(300, 2))).toBe(1);
  });
});
