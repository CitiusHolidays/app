import { Platform } from 'react-native';

/** The tab accessory's place on screen (board pick 01). */

/** iOS 26 and later draw the accessory natively, in liquid glass. */
export const NATIVE_ACCESSORY = Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) >= 26;
export const ACCESSORY_HEIGHT = 56;
/**
 * From the bottom inset to the top of the tab bar, for the floating capsule. iOS before 26 has the
 * 49pt bar; Android's bar is 80dp. Check on devices: the Phase 3 device run confirms both.
 */
export const TAB_BAR_TOP = Platform.OS === 'ios' ? 49 : 80;
