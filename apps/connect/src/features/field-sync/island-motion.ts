import { EASE_OUT, EASE_SLIDE, motion, space } from '@citius/ui';
import { StyleSheet } from 'react-native';
import { type EntryAnimationsValues, ReduceMotion, type SharedValue, withTiming } from 'react-native-reanimated';

import { connectThemes } from '@/lib/theme';

/**
 * The island's arrival and the room it takes at the top of a screen, as UI-thread
 * worklets: the status layer draws the island, this moves it.
 */

/** Between the island and the first block under it, when it takes room. */
export const ROOM_GAP = space.md;
/** The compact capsule's least height ("Sending 3 to the office", "Synced 07:12"). */
export const COMPACT_HEIGHT = 36;
/** The island arrives from a slightly smaller capsule (a large surface, so 0.92, above the 0.85 floor). */
const ISLAND_FROM = 0.92;
const FADE_IN_TIMING = { duration: motion.contentInsert, easing: EASE_OUT };
const SCALE_IN_TIMING = { duration: motion.surfaceIn, easing: EASE_OUT };
/** Reduced motion keeps the island's fades (opacity explains the change); only the scale goes. */
const REDUCED_TIMING = { duration: motion.quick, easing: EASE_OUT, reduceMotion: ReduceMotion.Never };
/**
 * The content making room slides as long as the capsule's morph, on a gentler in-out: it travels
 * the whole room (about 50 pt), where the capsule's edge moves only its change of size, and on the
 * morph's steep curve that travel came in one large step mid-slide. The two curves stay within 5 pt
 * of each other on the capsule's largest change (24 pt), inside the 12 pt gap under it.
 */
export const ROOM_TIMING = { duration: motion.morph, easing: EASE_SLIDE };

/** The room the island takes at the top of a screen: its spacer's height and the content's slide. */
export interface RoomValues {
  height: SharedValue<number>;
  /** A kept room only ever grows: it holds its height while the island is away (see `useIslandRoom`). */
  kept?: boolean;
  shift: SharedValue<number>;
}

/**
 * The compact island's room at the reader's text size: the capsule (its label's line, at least
 * 36pt), its hairline edges and the gap under it, rounded as `placeRoom` rounds the room the
 * island reports, so the island arriving finds its room already there. Connect's type scale is
 * the same light and dark.
 */
export function compactRoom(fontScale: number) {
  const label = connectThemes.light.type.label;
  const scale = Math.min(fontScale, label.maxFontSizeMultiplier ?? fontScale);
  return Math.round(Math.max(COMPACT_HEIGHT, label.lineHeight * scale) + 2 * StyleSheet.hairlineWidth + ROOM_GAP);
}

/**
 * Opens the island's room to `next` points: the height jumps there in one write, and the content
 * under it slides from where it was (minus the change) back to rest (E1). Height and slide are
 * written together on the UI thread, so the screen gets both in the same frame. Reduced motion:
 * the room changes at once, with no slide. A kept room never shrinks, so it moves nothing unless
 * the island arrives taller than the room already is.
 */
export function placeRoom({ height, kept, shift }: RoomValues, next: number, reduced: boolean) {
  'worklet';
  const target = kept === true ? Math.max(Math.round(next), height.get()) : Math.round(next);
  const change = target - height.get();
  if (change === 0) return;
  height.set(target);
  if (reduced) {
    shift.set(0);
    return;
  }
  shift.set(shift.get() - change);
  shift.set(withTiming(0, ROOM_TIMING));
}

/**
 * The island arriving: it fades in and grows from 0.92 out of the top centre, never from nothing.
 * Where it takes room, it opens the room in the same UI-thread frame it starts to draw, from the
 * size the layout animation is handed, so the capsule never shows over the card under it while
 * `onLayout` makes its way to React. Reduced motion: a 150 ms fade, and the room opens at once.
 */
export function islandIn(room: RoomValues | undefined, reduced: boolean) {
  return (values: EntryAnimationsValues) => {
    'worklet';
    if (room) placeRoom(room, values.targetHeight + ROOM_GAP, reduced);
    if (reduced) return { animations: { opacity: withTiming(1, REDUCED_TIMING) }, initialValues: { opacity: 0 } };
    return {
      animations: {
        opacity: withTiming(1, FADE_IN_TIMING),
        transform: [{ scale: withTiming(1, SCALE_IN_TIMING) }],
      },
      initialValues: { opacity: 0, transform: [{ scale: ISLAND_FROM }] },
    };
  };
}
