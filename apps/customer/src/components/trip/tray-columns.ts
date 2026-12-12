import { space } from '@citius/ui';
import { StyleSheet } from 'react-native';

/** The tray's inset, the space between its buttons, and a button's own side padding. */
export const TRAY_PAD = space.sm;
export const TRAY_GAP = space.sm;
export const CELL_PAD = space.xs;
/** The tray's hairline edge, which takes its width from inside the measured box like the inset does. */
export const TRAY_BORDER = StyleSheet.hairlineWidth;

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

/**
 * The room a row of buttons leaves spare: each button is laid out to the device's pixel grid, which
 * can round it up by a fraction of a point (a 3.41 density puts 1 pt across 3.41 pixels), and a
 * row a fraction over its room drops its last button under the others.
 */
export const ROUNDING_ROOM = 1;

/**
 * One button's least width with this many to a row: whole points, with `ROUNDING_ROOM` spare, so
 * the row always fits inside the tray's edge. The buttons grow back into the spare (`flexGrow`), so
 * the row still meets both edges.
 */
export function cellWidth(trayWidth: number, columns: number) {
  return Math.floor((trayWidth - TRAY_BORDER * 2 - TRAY_PAD * 2 - TRAY_GAP * (columns - 1) - ROUNDING_ROOM) / columns);
}

/** A button's least width when the tray sits compact in the middle of the screen (Direction A's 68 pt tiles). */
export const TILE = 68;

/**
 * The tray's width (Direction A): just wide enough for its buttons side by side, each a tile or its
 * widest label, and centred; the full width (`full`) when that is more than the screen has, where
 * `trayColumns` then wraps the buttons.
 */
export function compactTrayWidth(count: number, labelWidth: number, full: number) {
  const tile = Math.max(TILE, labelWidth + CELL_PAD * 2);
  return Math.min(full, Math.ceil(tile * count + TRAY_GAP * (count - 1) + TRAY_PAD * 2 + TRAY_BORDER * 2 + ROUNDING_ROOM));
}
