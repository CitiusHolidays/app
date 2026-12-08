import { space } from '@citius/ui';

/** The tray's inset, the space between its buttons, and a button's own side padding. */
export const TRAY_PAD = space.sm;
export const TRAY_GAP = space.sm;
export const CELL_PAD = space.xs;

/**
 * How many buttons a row of the tray holds: all of them while the widest label fits its button,
 * else half (two rows: two and two, or two and one), else one per row. Never a cut label: "Updat…"
 * on a narrow phone, "U…" at a large text size.
 */
export function trayColumns(count: number, trayWidth: number, labelWidth: number) {
  for (const columns of [count, Math.ceil(count / 2)]) {
    if (labelWidth <= cellWidth(trayWidth, columns) - CELL_PAD * 2) return columns;
  }
  return 1;
}

/** One button's width with this many to a row. */
export function cellWidth(trayWidth: number, columns: number) {
  return (trayWidth - TRAY_PAD * 2 - TRAY_GAP * (columns - 1)) / columns;
}
