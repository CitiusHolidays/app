import type { DestinationPhoto } from '@citius/backend/customer';
import { face, Icon, NightPoster, PlaneGlyph, PressableScale, space, SwapText, useAppTheme, useOneLine } from '@citius/ui';
import { Image } from 'expo-image';
import { NativeTabs } from 'expo-router/native-tabs';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { corners } from '@/components/corners';
import { coverUri, PREVIEW_WIDTH } from '@/features/trips/cover';

export interface AccessoryTrip {
  /** The destination's photo, as a small thumbnail beside its name (Direction A). */
  cover: DestinationPhoto | null;
  /** The first of its two lines: the destination, and "Today" while a stop is on today ("Kashmir · Today"). */
  heading: string;
  /** Its one line beside the minimised tab bar ("Kashmir · Today: Gulmarg gondola"). */
  inline: string;
  /** The second line: today's stop, or the trip's timing. */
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
export function TodayAccessory({ cover, heading, inline: oneLine, label, line, live, onPress }: AccessoryTrip) {
  const theme = useAppTheme();
  const lead = useOneLine('lead');
  const body = useOneLine('body');
  const placement = NativeTabs.BottomAccessory.usePlacement();
  const { fontScale } = useWindowDimensions();
  // The accessory is the system bar's height, which does not grow: past `TWO_LINE_MAX_SCALE` its
  // two lines no longer fit, so it reads in one, as it does inline.
  const inline = placement === 'inline' || fontScale > TWO_LINE_MAX_SCALE;
  return (
    <PressableScale accessibilityLabel={label} accessibilityRole="button" onPress={onPress} style={[styles.row, { minHeight: theme.minTarget, paddingHorizontal: inline ? space.md : space.lg }]}>
      {inline ? (
        <View style={[styles.dot, { backgroundColor: live ? theme.color.nowMark : theme.color.link }]} />
      ) : (
        <Thumbnail cover={cover} />
      )}
      {inline ? (
        <SwapText maxFontSizeMultiplier={ACCESSORY_MAX_SCALE} numberOfLines={1} style={styles.text} textStyle={[body, face(theme, 'medium')]} variant="secondary">
          {oneLine}
        </SwapText>
      ) : (
        <View style={styles.text}>
          <SwapText maxFontSizeMultiplier={ACCESSORY_MAX_SCALE} numberOfLines={1} textStyle={lead} variant="bodyStrong">
            {heading}
          </SwapText>
          {/* Full ink, not quiet: the bar is glass, and over a photo quiet words fall to about 2:1. */}
          <SwapText maxFontSizeMultiplier={ACCESSORY_MAX_SCALE} numberOfLines={1} textStyle={body} variant="secondary">
            {line}
          </SwapText>
        </View>
      )}
      <Icon color={theme.color.quiet} ios="chevron.right" md="chevron_right" size={14} />
    </PressableScale>
  );
}

/**
 * The destination at 34 pt: the photo's ~3 KB preview, the copy Journeys already keeps on the
 * phone (its BlurHash first), or with no photo the Citius night with the logo's plane in its middle.
 */
function Thumbnail({ cover }: { cover: DestinationPhoto | null }) {
  const theme = useAppTheme();
  return (
    <View importantForAccessibility="no-hide-descendants" style={[styles.thumb, { backgroundColor: theme.color.navy }]}>
      {cover ? (
        <Image
          cachePolicy="disk"
          contentFit="cover"
          placeholder={{ blurhash: cover.placeholder }}
          placeholderContentFit="cover"
          priority="low"
          recyclingKey={`${cover.path}:preview`}
          source={{ uri: coverUri(cover.path, PREVIEW_WIDTH) }}
          style={StyleSheet.absoluteFill}
          testID="accessory-photo"
        />
      ) : (
        <>
          <NightPoster planes={0} />
          <PlaneGlyph height={12} />
        </>
      )}
    </View>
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
  dot: { borderRadius: corners.pill, height: 8, width: 8 },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.sm + 2 },
  text: { flex: 1 },
  thumb: { alignItems: 'center', borderRadius: corners.small, height: 34, justifyContent: 'center', overflow: 'hidden', width: 34 },
});
