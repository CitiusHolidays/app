import { Text, type TextProps } from '@citius/ui';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';

import { ROLL_DOWN, ROLL_UP } from '@/lib/motion';
import { tickerChars } from '@/lib/ticker';

/**
 * A count that changes like iOS's numeric text (board pick 36): only the digits that changed roll,
 * up when it grows and down when it shrinks (160 ms, transform and opacity on the UI thread). A
 * screen opening shows it still, so motion only ever answers a tap. Screen readers hear the label
 * of the block around it, not the digits one by one.
 */
export function CountTicker({ style, tone, value, variant = 'answer' }: { style?: TextProps['style']; tone?: TextProps['tone']; value: string; variant?: TextProps['variant'] }) {
  // The roll is decided against the value shown before it (adjusted in render, not in an effect).
  const [shown, setShown] = useState(value);
  const [chars, setChars] = useState(() => tickerChars(value, value));
  if (shown !== value) {
    setChars(tickerChars(shown, value));
    setShown(value);
  }
  return (
    <LayoutAnimationConfig skipEntering>
      <View importantForAccessibility="no-hide-descendants" style={styles.row}>
        {chars.map((char) => (
          <Animated.View entering={char.roll === 'up' ? ROLL_UP : char.roll === 'down' ? ROLL_DOWN : undefined} key={char.key}>
            <Text style={style} tabular tone={tone} variant={variant}>
              {char.char}
            </Text>
          </Animated.View>
        ))}
      </View>
    </LayoutAnimationConfig>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row' } });
