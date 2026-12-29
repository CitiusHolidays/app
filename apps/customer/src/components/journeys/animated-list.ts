import { FlashList } from '@shopify/flash-list';
import { FlatList } from 'react-native';
import Animated from 'react-native-reanimated';

/** Journeys' list, its scroll read on the UI thread (FlashList hands Reanimated its scroll view). */
export const AnimatedFlashList = Animated.createAnimatedComponent(FlashList) as unknown as typeof FlashList;

/** The row of windows, its scroll read the same way. Reanimated's own `FlatList` puts a box of its own around each item, which would take the touches meant for the words reaching into it. */
export const AnimatedFlatList = Animated.createAnimatedComponent(FlatList) as unknown as typeof FlatList;
