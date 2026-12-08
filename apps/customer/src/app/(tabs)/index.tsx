import type { TripSummary } from '@citius/backend/customer';
import { usePerfMark } from '@citius/core/perf';
import { useToday } from '@citius/core/clock';
import { Icon, Pop, space, Surface, Text, useAppTheme } from '@citius/ui';
import { ObserveInteractiveMarker } from 'expo-observe';
import { router } from 'expo-router';
import { type ReactNode, useEffect, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { JourneysCover } from '@/components/journeys/cover';
import { flightStore } from '@/components/journeys/flight';
import { FlightOverlay } from '@/components/journeys/flight-overlay';
import { InvitePass } from '@/components/journeys/invite-pass';
import type { JourneysLayoutProps } from '@/components/journeys/layout-props';
import type { CardOpen } from '@/components/journeys/photo-card';
import { JourneysRails } from '@/components/journeys/rails-layout';
import { JourneysStack } from '@/components/journeys/stack';
import { Freshness } from '@/components/freshness';
import { NotSaved } from '@/components/trip-states';
import { featuredTrip, journeyRows } from '@/features/trips/model';
import { prefetchCover } from '@/features/trips/prefetch-cover';
import { formatLongDate } from '@/i18n/format';
import { useI18n } from '@/i18n/i18n';
import { usePullRefresh } from '@/lib/use-pull-refresh';
import { useJourneysData } from '@/specimens/use-seeded-data';
import { useVariants } from '@/specimens/use-specimen';

function openTrip(tripId: string) {
  router.push({ params: { id: tripId }, pathname: '/trip/[id]' });
}

/** First run: the mark settles inside two soft rings, once (the owner's empty-state reference). */
function NoTrips() {
  const theme = useAppTheme();
  const { t } = useI18n();
  return (
    <Surface variant="hero" style={styles.empty}>
      <View style={styles.rings}>
        <Pop delay={160} style={[StyleSheet.absoluteFill, { borderColor: theme.color.border, borderRadius: 68, borderWidth: 1 }]}>
          <View />
        </Pop>
        <Pop delay={80} style={[styles.innerRing, { borderColor: theme.color.border }]}>
          <View />
        </Pop>
        <Pop style={[styles.mark, { backgroundColor: theme.color.inset }]}>
          <Icon color={theme.color.primary} ios="airplane.departure" md="flight_takeoff" size={28} />
        </Pop>
      </View>
      <Text accessibilityRole="header" variant="section">
        {t('journeys.emptyTitle')}
      </Text>
      <Text style={styles.emptyBody} tone="muted">
        {t('journeys.emptyBody')}
      </Text>
    </Surface>
  );
}

const LAYOUTS: Record<'A' | 'B' | 'C', (props: JourneysLayoutProps) => ReactNode> = {
  A: JourneysStack,
  B: JourneysRails,
  C: JourneysCover,
};

/**
 * Journeys: the trip happening now or next, then upcoming and past trips (past trips stay), and
 * the invite pass. Three layouts for the owner to pick from (specimens/variants.ts): A the stack,
 * B rails of peek cards, C the lead trip as a full-bleed cover. Every one is virtualised, so only
 * the cards on or near the screen are mounted and load their photos. A card opened grows into its
 * trip (variant "open" A) or the trip is pushed (B, and always under reduced motion).
 */
export default function Journeys() {
  const theme = useAppTheme();
  const i18n = useI18n();
  const reduced = useReducedMotion();
  const variants = useVariants();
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

  // The trip most likely to be opened next: start its header photo now.
  const leadCover = featuredTrip(list, today)?.cover ?? null;
  useEffect(() => {
    prefetchCover(leadCover, width);
  }, [leadCover, width]);

  const onPressIn = (trip: TripSummary) => prefetchCover(trip.cover, width);
  const onOpen = ({ pixelWidth, rect, trip }: CardOpen) => {
    if (variants.open === 'A' && !reduced && rect && !flightStore.get()) {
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
  const status = (
    <>
      {trips.status === 'unavailable' ? <NotSaved /> : <Freshness offline={offline} savedAt={trips.status === 'live' ? null : trips.savedAt} />}
      {waiting ? <InvitePass finish={variants.pass} kind="waiting" onPress={openInvite} /> : null}
      {shown && list.length === 0 ? <NoTrips /> : null}
      {shown ? <ObserveInteractiveMarker params={{ saved: trips.status === 'saved', trips: list.length }} /> : null}
    </>
  );
  const Layout = LAYOUTS[variants.journeys];
  return (
    <View style={{ backgroundColor: theme.color.ground, flex: 1 }}>
      <Layout
        footer={waiting || trips.status === 'loading' ? null : <InvitePass finish={variants.pass} kind="entry" onPress={openInvite} />}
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
      {variants.open === 'A' ? <FlightOverlay hero={variants.hero} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: space.md, paddingVertical: space.xxl },
  emptyBody: { maxWidth: 320, textAlign: 'center' },
  innerRing: { borderRadius: 50, borderWidth: 1, height: 100, position: 'absolute', width: 100 },
  mark: { alignItems: 'center', borderRadius: 32, height: 64, justifyContent: 'center', width: 64 },
  rings: { alignItems: 'center', height: 136, justifyContent: 'center', width: 136 },
});
