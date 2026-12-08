import { FlashList } from '@shopify/flash-list';
import Animated from 'react-native-reanimated';

/** Journeys' list, its scroll read on the UI thread (FlashList hands Reanimated its scroll view). */
export const AnimatedFlashList = Animated.createAnimatedComponent(FlashList) as unknown as typeof FlashList;
