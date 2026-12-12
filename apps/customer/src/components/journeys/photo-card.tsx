import type { TripSummary } from '@citius/backend/customer';
import { perfMark } from '@citius/core/perf';
import { AvatarStack, PressableScale, space, Text, TitlePlane, useAppTheme, useLargeText } from '@citius/ui';
import { type ComponentRef, useRef } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { DestinationCover } from '@/components/destination-cover';
import { GlassChip, RoundChevron, TimingPill, TripProgress } from '@/components/photo-chrome';
import { TextScrim } from '@/components/text-scrim';
import { tripTimingText } from '@/features/trips/card-text';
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
 * A trip as its destination, after Direction A's journey card: the photo edge to edge with
 * rounded corners and a deep soft shadow, the timing in a bright pill (it rolls as the days
 * change) and a round glass chevron at the top, then on the darkened foot the destination in the
 * poster serif with Citius's orange plane, the group in mono capitals, the dates, one segment per
 * day while it is under way, and the traveller's party beside an outlined group chip. Pressing it
 * starts the full photo for the trip screen (intent prefetch); letting go reports where the card
 * sits, so it can grow into the trip. A trip with no photo is drawn on the Citius night poster.
 */
export function PhotoCard({
  height,
  lead = false,
  now,
  onOpen,
  onPressIn,
  ordinal,
  trip,
  width,
}: {
  height: number;
  /** The trip happening now or next: its photo loads first, and its sharp arrival is timed. */
  lead?: boolean;
  now: number;
  onOpen: (open: CardOpen) => void;
  onPressIn?: (trip: TripSummary) => void;
  /** Its place among Journeys' cards (the lead is 0), for the first-load experiment (CH7). */
  ordinal?: number;
  trip: TripSummary;
  width: number;
}) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const { frame, hide, open, pixelWidth, prime } = useCardOpen(trip, width, onOpen);
  const { live, stage, text } = tripTimingText(i18n, trip, now);
  const you = trip.travellerName ? i18n.t('trip.you', { name: trip.travellerName }) : null;
  const children = trip.minorCount > 0 ? i18n.tn('journeys.withChildren', trip.minorCount) : null;
  // Beside the traveller's face: the children with them, or else whose trip this is.
  const party = children ?? you;
  const group = trip.groupCode ? i18n.t('trip.group', { code: trip.groupCode }) : null;
  const role = trip.destination.length <= POSTER_NAME ? 'poster' : 'display';
  return (
    <FirstViewportRise ordinal={ordinal ?? Number.POSITIVE_INFINITY}>
      <PressableScale
        accessibilityLabel={[trip.destination, datesAndNights(i18n, trip), text, trip.groupName, you, children, group].filter(Boolean).join(', ')}
        accessibilityRole="button"
        onPress={open}
        onPressIn={() => {
          prime();
          onPressIn?.(trip);
        }}
      >
        <Animated.View style={[hide, { borderRadius: theme.radius.hero, boxShadow: theme.elevation.photo }]}>
          <View
            collapsable={false}
            ref={frame}
            style={[styles.card, { backgroundColor: theme.color.photoBase, borderRadius: theme.radius.hero, height, width }]}
          >
            <DestinationCover onSharp={lead ? markLeadCoverSharp : undefined} photo={trip.cover} pixelWidth={pixelWidth} priority={lead ? 'high' : 'low'} />
            <View style={styles.body}>
              <View style={styles.top}>
                <TimingPill live={live} text={text} />
                <RoundChevron />
              </View>
              <View>
                <TextScrim bleed={CARD_BLEED} />
                <View style={styles.name}>
                  {/* Never cut: a long name steps a size down and wraps onto as many lines as it needs. */}
                  <Text maxFontSizeMultiplier={TITLE_SCALE} style={styles.shrink} tone="onDark" variant={role}>
                    {trip.destination}
                  </Text>
                  <TitlePlane maxScale={TITLE_SCALE} variant={role} />
                </View>
                <Text numberOfLines={1} style={{ color: theme.color.onPhotoMuted, marginTop: space.xs + 2 }} variant="mono">
                  {trip.groupName}
                </Text>
                <Text numberOfLines={2} style={{ color: theme.color.onPhotoMuted, marginTop: space.sm + 2 }} variant="secondary">
                  {datesAndNights(i18n, trip)}
                </Text>
                <View style={{ marginTop: space.sm + 2 }}>
                  <TripProgress timing={stage.timing} />
                </View>
                <CardFoot group={group} party={party} travellerName={trip.travellerName} />
              </View>
            </View>
          </View>
        </Animated.View>
      </PressableScale>
    </FirstViewportRise>
  );
}

/** The card's foot: the traveller's face and party, and the group's chip (under them at a large text size, so neither is cut short). */
function CardFoot({ group, party, travellerName }: { group: string | null; party: string | null; travellerName: string | null | undefined }) {
  const theme = useAppTheme();
  const large = useLargeText();
  if (!travellerName && !group && !party) return null;
  return (
    <View style={[styles.foot, large && styles.footStacked]}>
      <View style={styles.party}>
        {travellerName ? <AvatarStack names={[travellerName]} onPhoto size={26} /> : null}
        {party ? (
          <Text numberOfLines={1} style={[styles.shrink, { color: theme.color.onPhotoMuted }]} variant="label">
            {party}
          </Text>
        ) : null}
      </View>
      {group ? <GlassChip label={group} /> : null}
    </View>
  );
}

function markLeadCoverSharp() {
  perfMark('customer', 'lead-cover-sharp');
}

/** The longest destination set at the poster size (46 pt); a longer name takes the display size (38 pt). */
const POSTER_NAME = 20;

/**
 * How far the card's destination grows with the text size. Past this a one-word name such as
 * "Rishikesh" no longer fits beside the plane on the 330 pt card and breaks mid-word ("Rishikes" /
 * "h" at the largest sizes).
 */
const TITLE_SCALE = 1.2;

/** The card's padding, which the darkening under its type reaches across to the photo's edges. */
const CARD_PAD = space.lg + 4;
const CARD_BLEED = { bottom: CARD_PAD, side: CARD_PAD };

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'space-between', padding: CARD_PAD, paddingTop: space.lg },
  card: { overflow: 'hidden' },
  foot: { alignItems: 'center', flexDirection: 'row', gap: space.sm, justifyContent: 'space-between', marginTop: space.md - 2 },
  footStacked: { alignItems: 'flex-start', flexDirection: 'column' },
  name: { alignItems: 'flex-start', flexDirection: 'row', gap: space.sm },
  party: { alignItems: 'center', flexDirection: 'row', flexShrink: 1, gap: space.sm },
  shrink: { flexShrink: 1 },
  top: { alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between' },
});
