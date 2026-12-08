import type { TripSummary } from '@citius/backend/customer';
import { PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { type ComponentRef, useRef } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { DestinationCover } from '@/components/destination-cover';
import { GlassChip, RoundChevron, TimingPill, TripProgress } from '@/components/photo-chrome';
import { partyChips, tripTimingText } from '@/features/trips/card-text';
import { datesAndNights } from '@/features/trips/labels';
import { photoWidth } from '@/features/trips/cover';
import { useI18n } from '@/i18n/i18n';

import { FirstViewportRise } from './first-viewport';
import { cardOpacity, flightMotion, hiddenTrip, primeStore, type Rect } from './flight';

export interface CardOpen {
  /** The card on screen, in window points, and the pixel width of its photo file. */
  pixelWidth: number;
  rect: Rect | null;
  trip: TripSummary;
}

/**
 * What a card needs to grow into its trip: a frame to measure, the pixel width of its photo file
 * (the flight reuses that file, mounted on press-in by `prime`), and its hiding while its photo
 * is in flight (`underFlight`: drawn again under the photo flying home; see `cardOpacity`).
 */
export function useCardOpen(trip: TripSummary, width: number, onOpen: (open: CardOpen) => void, underFlight = false) {
  const frame = useRef<ComponentRef<typeof View>>(null);
  const pixelWidth = photoWidth(Math.ceil(width * PixelRatio.get()));
  const hide = useAnimatedStyle(() => ({ opacity: cardOpacity(trip.tripId, hiddenTrip.get(), flightMotion.homeward.get(), underFlight) }));
  const open = () => {
    const view = frame.current;
    if (!view) return onOpen({ pixelWidth, rect: null, trip });
    view.measureInWindow((x, y, measuredWidth, measuredHeight) => onOpen({ pixelWidth, rect: { height: measuredHeight, width: measuredWidth, x, y }, trip }));
  };
  const prime = () => primeStore.set({ cardPixelWidth: pixelWidth, photo: trip.cover, tripId: trip.tripId });
  return { frame, hide, open, pixelWidth, prime };
}

/**
 * A trip as its destination, after board pick 10 and the website's account cards: the photo
 * edge to edge with rounded corners, the timing in a bright pill (it rolls as the days change) and
 * a round chevron at the top, then the destination in the serif over the darkened foot, its dates
 * in mono capitals, the group, a thin progress line while it is under way, and the traveller's own
 * facts as glass chips. Pressing it starts the full photo for the trip screen (intent prefetch);
 * letting go reports where the card sits, so it can grow into the trip.
 */
export function PhotoCard({
  height,
  now,
  onOpen,
  onPressIn,
  ordinal,
  trip,
  width,
}: {
  height: number;
  now: number;
  onOpen: (open: CardOpen) => void;
  onPressIn?: (trip: TripSummary) => void;
  /** Its place among Journeys' cards (the lead cover is 0), for the first-load experiment (CH7). */
  ordinal?: number;
  trip: TripSummary;
  width: number;
}) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const { frame, hide, open, pixelWidth, prime } = useCardOpen(trip, width, onOpen);
  const { live, stage, text } = tripTimingText(i18n, trip, now);
  const chips = partyChips(i18n, trip);
  return (
    <FirstViewportRise ordinal={ordinal ?? Number.POSITIVE_INFINITY}>
      <PressableScale
        accessibilityLabel={[trip.destination, datesAndNights(i18n, trip), text, trip.groupName].join(', ')}
        accessibilityRole="button"
        onPress={open}
        onPressIn={() => {
          prime();
          onPressIn?.(trip);
        }}
      >
        <Animated.View style={hide}>
          <View
            collapsable={false}
            ref={frame}
            style={[styles.card, { backgroundColor: theme.color.photoBase, borderRadius: theme.radius.hero, height, width }]}
          >
            <DestinationCover photo={trip.cover} pixelWidth={pixelWidth} priority="low" />
            <View style={[styles.body, { padding: space.lg + 4 }]}>
              <View style={styles.top}>
                <TimingPill live={live} text={text} />
                <RoundChevron />
              </View>
              <View style={{ gap: space.xs + 2 }}>
                <Text numberOfLines={2} tone="onDark" variant="title">
                  {trip.destination}
                </Text>
                <Text numberOfLines={1} style={{ color: theme.color.onPhotoMuted }} variant="mono">
                  {datesAndNights(i18n, trip)}
                </Text>
                <Text numberOfLines={1} style={{ color: theme.color.onPhotoMuted }} variant="secondary">
                  {trip.groupName}
                </Text>
                <TripProgress timing={stage.timing} />
                {chips.length ? (
                  <View style={styles.chips}>
                    {chips.map((chip) => (
                      <GlassChip key={chip} label={chip} />
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
          </View>
        </Animated.View>
      </PressableScale>
    </FirstViewportRise>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'space-between' },
  card: { overflow: 'hidden' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.xs },
  top: { alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between' },
});
