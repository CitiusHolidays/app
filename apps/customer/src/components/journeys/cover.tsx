import type { TripSummary } from '@citius/backend/customer';
import { perfMark } from '@citius/core/perf';
import { EASE_OUT, motion, PageTitle, PressableScale, space, Spacer, TAB_BAR_CLEARANCE, Text, useAppTheme } from '@citius/ui';
import { type ReactNode, useMemo, useState } from 'react';
import { Platform, RefreshControl, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DestinationCover } from '@/components/destination-cover';
import { GlassChip, RoundChevron, TimingPill, TripProgress } from '@/components/photo-chrome';
import { useRefreshColours } from '@/components/refresh-colours';
import { photoBand, statusVeilRange, veilIn } from '@/components/status-veil';
import { partyChips, tripTimingText } from '@/features/trips/card-text';
import { datesAndNights } from '@/features/trips/labels';
import type { JourneyRow } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';

import { AnimatedFlashList } from './animated-list';
import { FirstViewportRise } from './first-viewport';
import { hiddenTrip } from './flight';
import { type CardOpen, useCardOpen } from './photo-card';
import { JourneyRail } from './rail';
import { journeyRails, railOrdinals } from './rails';
import { cardSizes } from './sizes';
import { CoverSkeleton } from './skeletons';
import { StatusBarBackdrop, useJourneysScroll } from './top-backdrop';

function markLeadCoverSharp() {
  perfMark('customer', 'lead-cover-sharp');
}

/**
 * The lead trip as the screen's cover (board pick 09 brought to the list): its photo edge to edge
 * under the status bar, the screen's date and title over the top of it, and the trip's timing,
 * name, dates, group and the traveller's own facts on the darkened foot. The whole cover opens
 * the trip, and grows into it.
 */
function LeadCover({
  height,
  kicker,
  now,
  onHeight,
  onOpen,
  onPressIn,
  title,
  trip,
}: {
  /** Its height at rest; it grows past it when large text needs the room. */
  height: number;
  kicker: string;
  now: number;
  onHeight: (height: number) => void;
  onOpen: (open: CardOpen) => void;
  onPressIn: (trip: TripSummary) => void;
  title: string;
  trip: TripSummary;
}) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const i18n = useI18n();
  const { width } = useWindowDimensions();
  // The cover is the whole top of Journeys: it is drawn again under the photo flying home into it.
  const { frame, hide, open, pixelWidth, prime } = useCardOpen(trip, width, onOpen, true);
  // Under the photo flying home the cover shows only its photo: its words come back as the photo
  // lands, so they never show behind the photo in flight (C-S2).
  const words = useAnimatedStyle(() => {
    const away = hiddenTrip.get() === trip.tripId;
    return { opacity: away ? 0 : withTiming(1, { duration: motion.quick, easing: EASE_OUT }) };
  });
  const { live, stage, text } = tripTimingText(i18n, trip, now);
  const chips = partyChips(i18n, trip);
  return (
    <View>
      <FirstViewportRise ordinal={0}>
        <PressableScale
          accessibilityLabel={[trip.destination, datesAndNights(i18n, trip), text, trip.groupName].join(', ')}
          accessibilityRole="button"
          onPress={open}
          onPressIn={() => {
            prime();
            onPressIn(trip);
          }}
        >
          <Animated.View style={hide}>
            {/* At least `height`, and taller when large text needs it, so the chips never sit under the paper. */}
            <View
              collapsable={false}
              onLayout={(event) => onHeight(event.nativeEvent.layout.height)}
              ref={frame}
              style={[styles.cover, { backgroundColor: theme.color.photoBase, minHeight: height }]}
            >
              <DestinationCover onSharp={markLeadCoverSharp} photo={trip.cover} pixelWidth={pixelWidth} priority="high" scrim="top" />
              <Animated.View style={[styles.coverBody, { paddingBottom: space.xxl, paddingHorizontal: theme.frame, paddingTop: insets.top + space.md }, words]}>
                <View accessible accessibilityRole="header" style={{ gap: space.xs + 2 }}>
                  <Text style={{ color: theme.color.onPhotoMuted }} variant="mono">
                    {kicker}
                  </Text>
                  <Text tone="onDark" variant="display">
                    {title}
                  </Text>
                </View>
                <View style={{ gap: space.sm }}>
                  <View style={styles.footTop}>
                    <TimingPill live={live} text={text} />
                    <RoundChevron />
                  </View>
                  <Text numberOfLines={2} tone="onDark" variant="poster">
                    {trip.destination}
                  </Text>
                  {/* The cover grows with its words, so the dates and the client's name wrap rather
                      than lose their ends at a large text size (N7). */}
                  <Text style={{ color: theme.color.onPhotoMuted }} variant="mono">
                    {datesAndNights(i18n, trip)}
                  </Text>
                  <Text style={{ color: theme.color.onPhotoMuted }} variant="secondary">
                    {trip.groupName}
                  </Text>
                  <TripProgress timing={stage.timing} />
                  {chips.length ? (
                    <View style={styles.chips}>
                      {chips.map((chip) => (
                        <GlassChip key={chip} label={chip} wrap />
                      ))}
                    </View>
                  ) : null}
                </View>
              </Animated.View>
            </View>
          </Animated.View>
        </PressableScale>
        {/* The cover's foot tucks under a paper lip, as the trip's sheet does over its hero. */}
        <View style={[{ backgroundColor: theme.color.ground, borderTopLeftRadius: theme.radius.hero, borderTopRightRadius: theme.radius.hero, height: theme.radius.hero, marginTop: -theme.radius.hero }]} />
      </FirstViewportRise>
    </View>
  );
}

/** What the Journeys cover draws from; `app/(tabs)/index.tsx` builds it. */
interface JourneysCoverProps {
  /** The invite pass under the trips (or alone, under the empty state). */
  footer: ReactNode;
  kicker: string;
  /** Asking for the first answer: draw the cover's placeholder. */
  loading: boolean;
  onOpen: (open: CardOpen) => void;
  onPressIn: (trip: TripSummary) => void;
  refresh: { onRefresh: () => void; refreshing: boolean };
  rows: JourneyRow[];
  /** Freshness, "not saved", the empty state and the interactive marker: what sits above the trips. */
  status: ReactNode;
  title: string;
  today: number;
}

/** The space between the blocks above the trips (freshness, the invite pass, the empty state). */
export const COVER_GAP = space.lg + 4;

/**
 * Journeys as a cover: the lead trip full-bleed at the top, then the other trips as rails of peek
 * cards (board pick 10), and the pass. Without a lead trip (none yet, or nothing saved) the title
 * sits on the ground. The status bar is light while the photo is under it.
 */
export function JourneysCover({ footer, kicker, loading, onOpen, onPressIn, refresh, rows, status, title, today }: JourneysCoverProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { height, width } = useWindowDimensions();
  const sizes = cardSizes(width - theme.frame * 2, height);
  const lead = useMemo(() => {
    const row = rows.find((item) => item.kind === 'lead');
    return row && row.kind === 'lead' ? row.trip : null;
  }, [rows]);
  const rails = useMemo(() => journeyRails(rows), [rows]);
  // Each rail's first card's place among Journeys' cards, after the lead cover (CH7).
  const firstOrdinals = useMemo(() => railOrdinals(rails, Boolean(lead)), [lead, rails]);
  // The cover's edge, where the paper takes over under the status bar (from its laid-out height:
  // it grows past `sizes.cover` at a large text size).
  const [coverHeight, setCoverHeight] = useState<number | null>(null);
  const edge = (coverHeight ?? sizes.cover) - insets.top - theme.radius.hero;
  // Light status icons while the lead trip's photo is under them; the scheme's on paper (and over
  // the loading cover, which is paper-toned in light mode).
  const { onScroll, scrollY } = useJourneysScroll(lead ? edge : null);
  const coverTop = Boolean(lead) || loading;
  const refreshColours = useRefreshColours(Boolean(lead));
  return (
    <View style={styles.fill}>
      <AnimatedFlashList
        ListFooterComponent={
          <>
            {footer ? <View style={{ paddingHorizontal: theme.frame, paddingTop: space.sm }}>{footer}</View> : null}
            <Spacer height={insets.bottom + TAB_BAR_CLEARANCE} />
          </>
        }
        ListHeaderComponent={
          <>
            {lead ? (
              <LeadCover height={sizes.cover} kicker={kicker} now={today} onHeight={setCoverHeight} onOpen={onOpen} onPressIn={onPressIn} title={title} trip={lead} />
            ) : loading ? (
              <CoverSkeleton height={sizes.cover} kicker={kicker} label={t('common.loading')} title={title} />
            ) : (
              <View style={{ paddingHorizontal: theme.frame }}>
                <Spacer height={insets.top + space.md} />
                <PageTitle kicker={kicker} title={title} />
              </View>
            )}
            <View style={{ gap: COVER_GAP, marginTop: coverTop ? -space.sm : space.lg, paddingBottom: space.lg, paddingHorizontal: theme.frame }}>{status}</View>
          </>
        }
        contentInsetAdjustmentBehavior="never"
        data={rails}
        keyExtractor={(rail) => rail.key}
        onScroll={onScroll}
        refreshControl={
          <RefreshControl
            {...refreshColours}
            onRefresh={refresh.onRefresh}
            progressViewOffset={Platform.OS === 'android' ? insets.top : undefined}
            refreshing={refresh.refreshing}
          />
        }
        renderItem={({ item }) => <JourneyRail firstOrdinal={firstOrdinals.get(item.key) ?? 0} now={today} onOpen={onOpen} onPressIn={onPressIn} rail={item} />}
        scrollEventThrottle={16}
        style={{ backgroundColor: theme.color.ground }}
      />
      {/* Over the cover, the photo's own night under the clock from the moment the date above the
          title (space.md below the bar) would reach it; the ground's veil takes over as the paper
          lip reaches the bar, and the photo band goes. */}
      {lead ? <StatusBarBackdrop colour={theme.color.photoBase} scrollY={scrollY} stops={photoBand(space.md, edge)} /> : null}
      <StatusBarBackdrop scrollY={scrollY} stops={veilIn(coverTop ? [edge - space.md, edge] : statusVeilRange(space.md))} />
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.xs },
  cover: { overflow: 'hidden' },
  coverBody: { flex: 1, justifyContent: 'space-between' },
  fill: { flex: 1 },
  footTop: { alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'space-between' },
});
