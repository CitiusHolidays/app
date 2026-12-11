import { Platform } from 'react-native';

/** The tab accessory's place on screen (board pick 01). */

/** iOS 26 and later draw the accessory natively, in liquid glass. */
export const NATIVE_ACCESSORY = Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) >= 26;
export const ACCESSORY_HEIGHT = 56;
/**
 * The accessory's text stops growing at this multiple of its size, as the tab bar's own labels do:
 * the capsule's height is fixed, and one line of the title at this size still fits it.
 */
export const ACCESSORY_TEXT_CAP = 1.4;
/** Two lines (title, then count) fit the fixed height up to this text size; past it, one line. */
const TWO_LINES_MAX_SCALE = 1.2;

/** How many lines of words the accessory shows at this text size. */
export function accessoryLines(fontScale: number): 1 | 2 {
  return fontScale > TWO_LINES_MAX_SCALE ? 1 : 2;
}
/** The gap between the tab bar and the capsule, and between the capsule and the orb pill. */
export const DOCK_GAP = 8;
/** iOS's tab bar before 26: only a first guess, until the screen's own safe area is measured. */
const IOS_TAB_BAR = 49;

/**
 * Where the tab bar starts, measured up from the bottom edge of a tab screen's own view, before
 * that view has been measured. Android lays tab screens out above the bar (and the navigation bar,
 * gesture or 3-button), so the bar starts at the screen's edge. iOS runs the screen under the bar,
 * so the bar starts above the home indicator. The measured value replaces this on the first frame.
 */
export function guessBarTop(os: string, bottomInset: number) {
  return os === 'ios' ? bottomInset + IOS_TAB_BAR : 0;
}

/**
 * The bottoms of the floating capsule and the orb pill on a tab screen, from `barTop`: how far
 * above the screen's bottom edge the tab bar starts. The capsule sits one gap above the bar; the
 * pill one gap above the capsule while it shows, else where the capsule would be.
 */
export function dockBottoms(barTop: number, accessoryShown: boolean) {
  const accessory = barTop + DOCK_GAP;
  return { accessory, pill: accessoryShown ? accessory + ACCESSORY_HEIGHT + DOCK_GAP : accessory };
}

/** Room under a tab screen's last block, past its usual end, so it scrolls clear of the capsule. */
export const ACCESSORY_CLEARANCE = DOCK_GAP + ACCESSORY_HEIGHT + DOCK_GAP;
