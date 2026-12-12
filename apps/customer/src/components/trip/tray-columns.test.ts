import { cellWidth, compactTrayWidth, ROUNDING_ROOM, TILE, TRAY_BORDER, TRAY_GAP, TRAY_PAD, trayColumns } from './tray-columns';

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

describe('compactTrayWidth', () => {
  it('fits four tiles side by side, centred, when the labels are short', () => {
    const width = compactTrayWidth(4, 50, 358);
    expect(width).toBeLessThan(358);
    expect(trayColumns(4, width, 50)).toBe(4);
    expect(cellWidth(width, 4)).toBeGreaterThanOrEqual(TILE - 1);
  });

  it('grows with a long label, and takes the full width (then wraps) when that is not enough', () => {
    expect(compactTrayWidth(4, 70, 358)).toBeGreaterThan(compactTrayWidth(4, 50, 358));
    const full = compactTrayWidth(4, 200, 358);
    expect(full).toBe(358);
    expect(trayColumns(4, full, 200)).toBeLessThan(4);
  });
});
