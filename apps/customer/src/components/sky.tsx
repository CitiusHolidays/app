import { Image } from 'expo-image';
import { type ImageStyle, type StyleProp, StyleSheet } from 'react-native';

import { SKY } from './sky-picture';

/** The drawn sky, filling what holds it (`style` places it otherwise). `onShown` says when it is on screen. */
export function Sky({ onShown, style }: { onShown?: () => void; style?: StyleProp<ImageStyle> }) {
  return (
    <Image
      accessible={false}
      cachePolicy="memory-disk"
      contentFit="cover"
      onDisplay={onShown}
      priority="high"
      source={SKY}
      style={style ?? StyleSheet.absoluteFill}
      testID="drawn-sky"
      transition={0}
    />
  );
}
