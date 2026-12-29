import { useAppTheme } from '@citius/ui';
import { type ReactNode, useState } from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

const EDGE = 2;

/**
 * A ring around one control while a hardware keyboard is on it. The phone's own highlight is a pale wash over
 * the control, which nobody sees on a dark button. A finger never brings the ring: a touch gives these no focus.
 *
 * `radius`: how round the control is. `gap`: what is left between it and the ring.
 */
export function FocusRing({ children, gap = 2, radius, style }: { children: (focus: { onBlur: () => void; onFocus: () => void }) => ReactNode; gap?: number; radius: number; style?: StyleProp<ViewStyle> }) {
  const theme = useAppTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={style}>
      {children({ onBlur: () => setFocused(false), onFocus: () => setFocused(true) })}
      {focused ? <View pointerEvents="none" style={[styles.ring, { borderColor: theme.color.link, borderRadius: radius + gap + EDGE, inset: -gap - EDGE }]} testID="focus-ring" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ ring: { borderWidth: EDGE, position: 'absolute' } });
