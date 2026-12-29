import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { roomUnderWords } from './row-foot';

/**
 * What stands right under the words of the trip at the front, not under the tallest trip's: that
 * room put a waiting invite's foot behind the "today" bar of an iPhone's tab bar. It moves with the
 * row, and is not shown before the front trip's words are laid out, so it never jumps into place.
 */
export function UnderRow({ at, children, heights }: { at: SharedValue<number>; children: ReactNode; heights: readonly number[] }) {
  // A new view once the place is known: an animated view first draws the place it was made with.
  if (!heights[0]) return <View style={styles.waiting} testID="under-row">{children}</View>;
  return <Placed at={at} heights={heights}>{children}</Placed>;
}

function Placed({ at, children, heights }: { at: SharedValue<number>; children: ReactNode; heights: readonly number[] }) {
  const underWords = useAnimatedStyle(() => ({ transform: [{ translateY: -roomUnderWords(heights, at.get()) }] }));
  return <Animated.View style={underWords} testID="under-row">{children}</Animated.View>;
}

const styles = StyleSheet.create({ waiting: { opacity: 0 } });
