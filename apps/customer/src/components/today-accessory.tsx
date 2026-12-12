import type { DestinationPhoto } from '@citius/backend/customer';
import { Icon, PressableScale, space, SwapText, useAppTheme } from '@citius/ui';
import { NativeTabs } from 'expo-router/native-tabs';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { DestinationCover } from '@/components/destination-cover';

export interface AccessoryTrip {
  /** The destination's photo, as a small thumbnail beside its name (Direction A). */
  cover: DestinationPhoto | null;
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
 * today's stop, or when it starts. Expanded, it reads in two lines beside the destination's photo
 * (Direction A); tucked inline beside the minimised tab bar, one line after a live dot. Tapping it opens the trip. When the stop changes, its
 * words swap in place with a 4 pt rise (F4; a cross-fade under reduced motion).
 */
export function TodayAccessory({ cover, destination, label, line, live, onPress }: AccessoryTrip) {
  const theme = useAppTheme();
  const placement = NativeTabs.BottomAccessory.usePlacement();
  const { fontScale } = useWindowDimensions();
  // The accessory is the system bar's height, which does not grow: past `TWO_LINE_MAX_SCALE` its
  // two lines no longer fit, so it reads in one, as it does inline.
  const inline = placement === 'inline' || fontScale > TWO_LINE_MAX_SCALE;
  return (
    <PressableScale accessibilityLabel={label} accessibilityRole="button" onPress={onPress} style={[styles.row, { minHeight: theme.minTarget, paddingHorizontal: inline ? space.md : space.lg }]}>
      {inline ? (
        <View style={[styles.dot, { backgroundColor: live ? theme.color.live : theme.color.primary }]} />
      ) : (
        <View style={[styles.thumb, { backgroundColor: theme.color.photoBase }]}>
          <DestinationCover photo={cover} priority="low" scrim="none" />
        </View>
      )}
      {inline ? (
        <SwapText maxFontSizeMultiplier={ACCESSORY_MAX_SCALE} numberOfLines={1} style={styles.text} variant="label">
          {`${destination} · ${line}`}
        </SwapText>
      ) : (
        <View style={styles.text}>
          <SwapText maxFontSizeMultiplier={ACCESSORY_MAX_SCALE} numberOfLines={1} variant="bodyStrong">
            {destination}
          </SwapText>
          <SwapText maxFontSizeMultiplier={ACCESSORY_MAX_SCALE} numberOfLines={1} tone="muted" variant="label">
            {line}
          </SwapText>
        </View>
      )}
      <Icon color={theme.color.muted} ios="chevron.right" md="chevron_right" size={14} />
    </PressableScale>
  );
}

/**
 * The accessory sits in the system's bar, at the bar's height: like the tab bar's own labels, its
 * words grow with the phone's text only as far as that height holds them, two lines up to 1.2x
 * and one line beyond that, up to 2x. The whole trip is on the trip page, at full size.
 */
const TWO_LINE_MAX_SCALE = 1.2;
const ACCESSORY_MAX_SCALE = 2;

const styles = StyleSheet.create({
  dot: { borderRadius: 4, height: 8, width: 8 },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.sm + 2 },
  text: { flex: 1 },
  thumb: { borderRadius: 10, height: 34, overflow: 'hidden', width: 34 },
});
