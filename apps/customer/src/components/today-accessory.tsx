import type { DestinationPhoto } from '@citius/backend/customer';
import { face, Icon, PressableScale, space, SwapText, useAppTheme, useOneLine } from '@citius/ui';
import { Image } from 'expo-image';
import { NativeTabs } from 'expo-router/native-tabs';
import { type StyleProp, StyleSheet, type TextStyle, useWindowDimensions, View } from 'react-native';

import { corners } from '@/components/corners';
import { viewHeight } from '@/components/journeys/shade';
import { TripWindow } from '@/components/journeys/trip-window';
import { GLASS, WINDOW } from '@/components/journeys/window-art';
import { coverUri, photoPosition, PREVIEW_WIDTH } from '@/features/trips/cover';

export interface AccessoryTrip {
  /** When the stop starts, after its name ("at 10:15"); null when the plan gives it no time. */
  at: string | null;
  /** The destination's photo, seen through a small plane window beside its name. */
  cover: DestinationPhoto | null;
  /** The first of its two lines, and the only one at a large text size: "Kashmir, today". */
  heading: string;
  /** Its one line beside the minimised tab bar ("Kashmir · Gulmarg gondola"), before the time. */
  inline: string;
  /** The second line: today's stop, or which day it is. */
  line: string;
  onPress: () => void;
  /** The whole accessory read as one button. */
  label: string;
}

/**
 * The trip under way, above the tab bar (iOS 26): its destination and today's stop, in two lines
 * beside the trip's own small window; tucked inline beside the minimised tab bar, or at a large
 * text size, one line after a live dot. Tapping it opens the trip. When the stop changes, its words
 * swap in place with a 4 pt rise (a cross-fade under reduced motion).
 */
export function TodayAccessory({ at, cover, heading, inline: oneLine, label, line, onPress }: AccessoryTrip) {
  const theme = useAppTheme();
  const lead = useOneLine('lead') ?? hindiLine(theme.type.bodyStrong);
  const body = useOneLine('body') ?? hindiLine(theme.type.secondary);
  const placement = NativeTabs.BottomAccessory.usePlacement();
  const { fontScale } = useWindowDimensions();
  // The accessory is the system bar's height, which does not grow: once its two lines are taller,
  // it reads in one, as it does inline.
  const tucked = placement === 'inline';
  const inline = tucked || (lead.lineHeight + body.lineHeight) * fontScale > BAR_HEIGHT;
  return (
    <PressableScale
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      outerStyle={styles.fill}
      // Its own solid ground, over the whole of the system's glass: iOS 26 draws the accessory on
      // Liquid Glass, which takes on whatever scrolls beneath, and over a bright photo at night words
      // on it measured 3.4:1. Older iPhones and Android have no such bar.
      style={[styles.row, styles.fill, { backgroundColor: theme.color.bar, minHeight: theme.minTarget, paddingHorizontal: inline ? space.md : space.lg }]}
    >
      {inline ? (
        <View style={[styles.dot, { backgroundColor: theme.color.nowMark }]} />
      ) : (
        <Thumbnail cover={cover} />
      )}
      {inline ? (
        <View style={styles.text}>
          <TimedLine at={tucked ? at : null} style={[body, face(theme, 'medium')]}>
            {tucked ? oneLine : heading}
          </TimedLine>
        </View>
      ) : (
        <View style={styles.text}>
          <SwapText maxFontSizeMultiplier={ACCESSORY_MAX_SCALE} numberOfLines={1} textStyle={lead} variant="bodyStrong">
            {heading}
          </SwapText>
          <TimedLine at={at} style={body} tone="quiet">
            {line}
          </TimedLine>
        </View>
      )}
      <Icon color={theme.color.quiet} ios="chevron.right" md="chevron_right" size={inline ? 14 : 22} />
    </PressableScale>
  );
}

/** One line of the bar: its words, cut short when they are long, then the time, which never is. */
function TimedLine({ at, children, style, tone }: { at: string | null; children: string; style: StyleProp<TextStyle>; tone?: 'quiet' }) {
  return (
    <View style={styles.timed}>
      <SwapText maxFontSizeMultiplier={ACCESSORY_MAX_SCALE} numberOfLines={1} style={styles.words} textStyle={style} tone={tone} variant="secondary">
        {children}
      </SwapText>
      {at ? (
        <SwapText maxFontSizeMultiplier={ACCESSORY_MAX_SCALE} numberOfLines={1} style={styles.at} textStyle={style} tone={tone} variant="secondary">
          {at}
        </SwapText>
      ) : null}
    </View>
  );
}

/** The little window: its unit, and the clear edge of its picture left out of the bar, in units. */
const UNIT = 0.7;
const EDGE = { side: 5.6, top: 7 } as const;
/** All but fully up, as the trip's own window stands while it is under way. */
const SHADE_UP = 0.95;

/**
 * The trip's window, small: the photo's ~3 KB preview behind the glass, the copy Journeys already
 * keeps on the phone (its BlurHash first), or with no photo the drawn sky, as on Journeys.
 */
function Thumbnail({ cover }: { cover: DestinationPhoto | null }) {
  const height = viewHeight(cover, SHADE_UP) * UNIT;
  return (
    <View importantForAccessibility="no-hide-descendants" style={styles.thumb}>
      <TripWindow size="small" style={styles.window} unit={UNIT} up={SHADE_UP}>
        {cover ? (
          <Image
            cachePolicy="disk"
            contentFit="cover"
            contentPosition={photoPosition(cover, { height, width: GLASS.width * UNIT })}
            placeholder={{ blurhash: cover.placeholder }}
            placeholderContentFit="cover"
            priority="low"
            recyclingKey={`${cover.path}:preview`}
            source={{ uri: coverUri(cover.path, PREVIEW_WIDTH) }}
            style={[styles.photo, { height }]}
            testID="accessory-photo"
          />
        ) : null}
      </TripWindow>
    </View>
  );
}

/**
 * The accessory sits in the system's bar, at the bar's height: like the tab bar's own labels, its
 * words grow with the phone's text only as far as that height holds them: two lines up to 1.2x in
 * Latin letters and just over 1x in Hindi, whose lines are taller, and one line beyond that, up to
 * 2x. The whole trip is on the trip page, at full size.
 */
const BAR_HEIGHT = 48;
/** Hindi in the bar: 1.4 times its size, over the 1.31 its letters and marks take, where the roles' own lines would not fit even at 1x. */
const HINDI_LINE = 1.4;
const hindiLine = ({ fontSize }: { fontSize: number }) => ({ lineHeight: Math.ceil(fontSize * HINDI_LINE) });
const ACCESSORY_MAX_SCALE = 2;

const styles = StyleSheet.create({
  at: { flexShrink: 0 },
  dot: { borderRadius: corners.pill, height: 8, width: 8 },
  fill: { flex: 1 },
  row: { alignItems: 'center', borderRadius: corners.pill, flexDirection: 'row', gap: space.sm + 2 },
  text: { flex: 1 },
  photo: { left: 0, position: 'absolute', right: 0, top: 0 },
  thumb: { borderRadius: corners.small, height: (WINDOW.height - 2 * EDGE.top) * UNIT, overflow: 'hidden', width: (WINDOW.width - 2 * EDGE.side) * UNIT },
  timed: { flexDirection: 'row', gap: space.xs },
  window: { left: -EDGE.side * UNIT, position: 'absolute', top: -EDGE.top * UNIT },
  words: { flexShrink: 1 },
});
