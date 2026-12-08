import { Icon, PressableScale, space, SwapText, useAppTheme } from '@citius/ui';
import { NativeTabs } from 'expo-router/native-tabs';
import { StyleSheet, View } from 'react-native';

export interface AccessoryTrip {
  destination: string;
  /** Today's stop, or the trip's timing. */
  line: string;
  live: boolean;
  onPress: () => void;
  /** The whole accessory read as one button. */
  label: string;
}

/**
 * The trip happening now or next, above the tab bar (board pick 01, iOS 26): its destination and
 * today's stop, or when it starts. Expanded, it reads in two lines with a live dot; tucked inline
 * beside the minimised tab bar, one line. Tapping it opens the trip. When the stop changes, its
 * words swap in place with a 4 pt rise (F4; a cross-fade under reduced motion).
 */
export function TodayAccessory({ destination, label, line, live, onPress }: AccessoryTrip) {
  const theme = useAppTheme();
  const placement = NativeTabs.BottomAccessory.usePlacement();
  const inline = placement === 'inline';
  return (
    <PressableScale accessibilityLabel={label} accessibilityRole="button" onPress={onPress} style={[styles.row, { minHeight: theme.minTarget, paddingHorizontal: inline ? space.md : space.lg }]}>
      <View style={[styles.dot, { backgroundColor: live ? theme.color.live : theme.color.primary }]} />
      {inline ? (
        <SwapText numberOfLines={1} style={styles.text} variant="label">
          {`${destination} · ${line}`}
        </SwapText>
      ) : (
        <View style={styles.text}>
          <SwapText numberOfLines={1} variant="bodyStrong">
            {destination}
          </SwapText>
          <SwapText numberOfLines={1} tone="muted" variant="label">
            {line}
          </SwapText>
        </View>
      )}
      <Icon color={theme.color.muted} ios="chevron.right" md="chevron_right" size={14} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  dot: { borderRadius: 4, height: 8, width: 8 },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.sm + 2 },
  text: { flex: 1 },
});
