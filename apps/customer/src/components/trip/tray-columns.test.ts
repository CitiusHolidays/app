import { cellWidth, ROUNDING_ROOM, TRAY_BORDER, TRAY_GAP, TRAY_PAD, trayColumns } from './tray-columns';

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

  it('fits a row of its buttons inside the tray edge, so two rows of two never fall to one half-width column', () => {
    // AX5 on a 402 pt iPhone (tray 362), and Android at density 546 (tray 276.48, 3.41 px a point).
    for (const trayWidth of [276.48, 300, 316, 358, 359.5, 362, 398]) {
      for (const columns of [4, 2]) {
        const row = cellWidth(trayWidth, columns) * columns + TRAY_GAP * (columns - 1);
        // A whole point spare for each button to round up to the pixel grid.
        expect(row + ROUNDING_ROOM).toBeLessThanOrEqual(trayWidth - TRAY_BORDER * 2 - TRAY_PAD * 2);
      }
    }
  });
});
