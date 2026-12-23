import type { TripSummary } from '@citius/backend/customer';
import { usePerfMark } from '@citius/core/perf';
import { useToday } from '@citius/core/clock';
import { Icon, motion, space, staggerDelay, Surface, Text, useAppTheme, useHeldEntrance, useReducedMotion } from '@citius/ui';
import { ObserveInteractiveMarker } from 'expo-observe';
import { router } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { corners } from '@/components/corners';
import { COVER_GAP, JourneysCover } from '@/components/journeys/cover';
import { FirstViewportProvider, useFirstViewport } from '@/components/journeys/first-viewport';
import { flightStore } from '@/components/journeys/flight';
import { FlightOverlay } from '@/components/journeys/flight-overlay';
import { InvitePass } from '@/components/journeys/invite-pass';
import type { CardOpen } from '@/components/journeys/photo-card';
import { Freshness } from '@/components/freshness';
import { useLaunchShown } from '@/components/launch-curtain';
import { NotSaved } from '@/components/trip-states';
import { featuredTrip, journeyRows } from '@/features/trips/model';
import { prefetchCover } from '@/features/trips/prefetch-cover';
import { formatLongDate } from '@/i18n/format';
import { useI18n } from '@/i18n/i18n';
import { usePullRefresh } from '@/lib/use-pull-refresh';
import { useJourneysData } from '@/specimens/use-seeded-data';
import { useStaggerExperiment } from '@/specimens/use-specimen';

function openTrip(tripId: string) {
  router.push({ params: { id: tripId }, pathname: '/trip/[id]' });
}

/** The `index`-th part of the empty state's mark (CH6): fades in and settles from 96% over 250 ms. */
const ringIn = (index: number) => ({ delay: staggerDelay(index) ?? 0, fromScale: motion.scale.surface });
const MARK_IN = ringIn(0);
const INNER_RING_IN = ringIn(1);
const OUTER_RING_IN = ringIn(2);

/**
 * First run: the mark settles, then the two soft rings around it, once (the owner's empty-state
 * reference). Each fades in from 96% over 250 ms, 0, 40 and 70 ms apart, without turning (CH6);
 * the words are there from the first frame. On a cold start it waits for the launch screen to
 * leave, so the stagger is seen. Reduced motion: they fade together over 150 ms.
 */
function NoTrips() {
  const theme = useAppTheme();
  const { t } = useI18n();
  const shown = useLaunchShown();
  const markIn = useHeldEntrance(shown, MARK_IN);
  const innerIn = useHeldEntrance(shown, INNER_RING_IN);
  const outerIn = useHeldEntrance(shown, OUTER_RING_IN);
  return (
    <Surface variant="hero" style={styles.empty}>
      {/* A picture: the mark and its rings say nothing a screen reader should read. */}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.rings}>
        <Animated.View style={[styles.outerRing, { borderColor: theme.color.line }, outerIn]} testID="empty-ring-outer" />
        <Animated.View style={[styles.innerRing, { borderColor: theme.color.line }, innerIn]} testID="empty-ring-inner" />
        <Animated.View style={[styles.mark, { backgroundColor: theme.color.fill }, markIn]} testID="empty-mark">
          <Icon color={theme.color.link} ios="airplane.departure" md="flight_takeoff" size={28} />
        </Animated.View>
      </View>
      <Text accessibilityRole="header" style={styles.emptyTitle} variant="section">
        {t('journeys.emptyTitle')}
      </Text>
      <Text style={styles.emptyBody} tone="quiet">
        {t('journeys.emptyBody')}
      </Text>
    </Surface>
  );
}

/**
 * What sits above the trips: the freshness line (or "not saved"), the waiting invite and the empty
 * state. The freshness line comes first; the cover's gap falls under it only when a block follows.
 */
function JourneysStatus({
  count,
  offline,
  onInvite,
  trips,
  waiting,
}: {
  count: number;
  offline: boolean;
  onInvite: () => void;
  trips: ReturnType<typeof useJourneysData>['trips'];
  waiting: boolean;
}) {
  const shown = trips.status === 'live' || trips.status === 'saved';
  const empty = shown && count === 0;
  const followed = waiting || empty;
  return (
    <>
      {trips.status === 'unavailable' ? (
        <NotSaved />
      ) : (
        <Freshness edge="bottom" gap={followed ? COVER_GAP : 0} offline={offline} savedAt={trips.status === 'live' ? null : trips.savedAt} />
      )}
      {waiting ? <InvitePass kind="waiting" onPress={onInvite} /> : null}
      {empty ? <NoTrips /> : null}
      {shown ? <ObserveInteractiveMarker params={{ saved: trips.status === 'saved', trips: count }} /> : null}
    </>
  );
}

/**
 * Journeys: the trip happening now or next as a full-bleed cover, then upcoming and past trips
 * (past trips stay) as rails of peek cards, and the invite pass. Virtualised, so only the cards on
 * or near the screen are mounted and load their photos. A card opened grows into its trip; under
 * reduced motion the trip is pushed.
 */
export default function Journeys() {
  const theme = useAppTheme();
  const i18n = useI18n();
  const reduced = useReducedMotion();
  const { offline, pendingInvite, trips } = useJourneysData();
  // Every trip's phase, timing and the date above the title follow the calendar day alone, so the
  // rows are rebuilt at midnight rather than every minute.
  const today = useToday();
  const { width } = useWindowDimensions();
  const list = useMemo(() => trips.data ?? [], [trips.data]);
  const rows = useMemo(() => journeyRows(list, today), [list, today]);
  const refresh = usePullRefresh(trips.status === 'live');
  const shown = trips.status === 'live' || trips.status === 'saved';
  usePerfMark('customer', 'trips-visible', shown && list.length > 0);
  // CH7's experiment (dev flag): the first cards this Journeys shows rise in, once.
  const firstViewport = useFirstViewport(useStaggerExperiment(), list.length > 0);

  // The trip most likely to be opened next: start its header photo now.
  const leadCover = featuredTrip(list, today)?.cover ?? null;
  useEffect(() => {
    prefetchCover(leadCover, width, 'disk');
  }, [leadCover, width]);

  const onPressIn = (trip: TripSummary) => prefetchCover(trip.cover, width, 'memory');
  const onOpen = ({ pixelWidth, rect, trip }: CardOpen) => {
    if (!reduced && rect && !flightStore.get()) {
      flightStore.set({ card: rect, cardPixelWidth: pixelWidth, phase: 'out', photo: trip.cover, tripId: trip.tripId });
      return;
    }
    openTrip(trip.tripId);
  };
  const openInvite = () => {
    if (pendingInvite && pendingInvite !== 'seed') router.push({ params: { token: pendingInvite }, pathname: '/invite' });
    else router.push('/invite-entry');
  };

  const waiting = Boolean(pendingInvite);
  const status = <JourneysStatus count={list.length} offline={offline} onInvite={openInvite} trips={trips} waiting={waiting} />;
  return (
    <View style={{ backgroundColor: theme.color.paper, flex: 1 }}>
      <FirstViewportProvider value={firstViewport}>
        <JourneysCover
          footer={waiting || trips.status === 'loading' ? null : <InvitePass kind="entry" onPress={openInvite} />}
          kicker={formatLongDate(i18n.language.intl, today)}
          loading={trips.status === 'loading'}
          onOpen={onOpen}
          onPressIn={onPressIn}
          refresh={refresh}
          rows={rows}
          status={status}
          title={i18n.t('journeys.title')}
          today={today}
        />
      </FirstViewportProvider>
      <FlightOverlay />
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: space.md, paddingVertical: space.xxl },
  emptyBody: { maxWidth: 320, textAlign: 'center' },
  emptyTitle: { textAlign: 'center' },
  innerRing: { borderRadius: corners.pill, borderWidth: 1, height: 100, position: 'absolute', width: 100 },
  outerRing: { ...StyleSheet.absoluteFill, borderRadius: corners.pill, borderWidth: 1 },
  mark: { alignItems: 'center', borderRadius: corners.pill, height: 64, justifyContent: 'center', width: 64 },
  rings: { alignItems: 'center', height: 136, justifyContent: 'center', width: 136 },
});
