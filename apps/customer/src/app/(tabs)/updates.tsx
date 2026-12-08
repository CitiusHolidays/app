import type { TripSummary } from '@citius/backend/customer';
import { useToday } from '@citius/core/clock';
import { PageTitle, SectionTitle, space, TAB_BAR_CLEARANCE, Text, useAppTheme } from '@citius/ui';
import { router } from 'expo-router';
import { Platform, RefreshControl, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { StatusBarBackdrop, useScrollY } from '@/components/journeys/top-backdrop';
import { useRefreshColours } from '@/components/refresh-colours';
import { statusVeilRange, tabScrollRest, veilIn } from '@/components/status-veil';
import { tripDates } from '@/features/trips/labels';
import { NotSaved } from '@/components/trip-states';
import { Freshness } from '@/components/freshness';
import { ThreadSkeleton, UpdateMessage, UpdatesEmpty, UpdatesSkeleton } from '@/components/updates/thread';
import { useCustomerSession } from '@/features/session/session';
import { splitTrips } from '@/features/trips/model';
import { threadOf } from '@/features/trips/thread';
import { useTrip, useTrips } from '@/features/trips/use-trips';
import { useI18n } from '@/i18n/i18n';
import { usePullRefresh } from '@/lib/use-pull-refresh';

/** At most this many trips feed the tab: the ones under way or coming up. */
const MAX_TRIPS = 4;
/** The latest messages shown per trip; "See all" opens the rest. */
const SHOWN_PER_TRIP = 5;

/** One trip's latest messages, as the foot of its thread; "See all" opens the whole thread. */
function TripUpdates({ trip }: { trip: TripSummary }) {
  const i18n = useI18n();
  const detail = useTrip(trip.tripId);
  const all = detail.data?.announcements ?? [];
  // The newest few (the trip holds them newest first), drawn as a thread reads: oldest of them on top.
  const thread = threadOf(all.slice(0, SHOWN_PER_TRIP));
  return (
    <View style={{ gap: space.sm }}>
      <SectionTitle
        action={
          all.length > thread.length
            ? { label: i18n.t('common.seeAll'), onPress: () => router.push({ params: { id: trip.tripId }, pathname: '/trip/[id]/updates' }) }
            : undefined
        }
      >
        {trip.destination}
      </SectionTitle>
      <Text tone="muted" variant="label">
        {tripDates(i18n, trip)}
      </Text>
      {/* The thread spaces its own messages, so they sit as closely as on the trip's updates. */}
      <View>
        {detail.status === 'loading' ? <ThreadSkeleton label={i18n.t('common.loading')} /> : null}
        {detail.status === 'unavailable' ? <NotSaved /> : null}
        {(detail.status === 'live' || detail.status === 'saved') && thread.length === 0 ? <UpdatesEmpty text={i18n.t('trip.noUpdates')} /> : null}
        {thread.map((message) => (
          <UpdateMessage key={message.announcement.id} message={message} />
        ))}
      </View>
    </View>
  );
}

/** Messages from tour managers on the trips under way or coming up, one virtualised section per trip. */
export default function Updates() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const trips = useTrips();
  const { offline } = useCustomerSession();
  // Which trips are past follows the calendar day.
  const today = useToday();
  const { active } = splitTrips(trips.data ?? [], today);
  const shown = active.slice(0, MAX_TRIPS);
  const refresh = usePullRefresh(trips.status === 'live');
  const refreshColours = useRefreshColours();
  // No header bar: the list scrolls up under the clock, so the ground's veil comes in behind it.
  const { onScroll, scrollY } = useScrollY();
  const { gap, rest } = tabScrollRest(Platform.OS, insets.top, space.sm, space.md);
  return (
    <View style={{ backgroundColor: theme.color.ground, flex: 1 }}>
    <Animated.FlatList
      ItemSeparatorComponent={() => <View style={{ height: space.xl }} />}
      ListEmptyComponent={
        trips.status === 'loading' ? (
          <UpdatesSkeleton label={t('common.loading')} />
        ) : trips.status === 'unavailable' ? (
          <NotSaved />
        ) : (
          <UpdatesEmpty text={t('updates.empty')} />
        )
      }
      ListHeaderComponent={
        <View style={{ gap: space.lg + 4, paddingBottom: space.lg + 4 }}>
          <PageTitle title={t('updates.title')} />
          {trips.status === 'unavailable' ? null : <Freshness offline={offline} savedAt={trips.status === 'live' ? null : trips.savedAt} />}
        </View>
      }
      contentContainerStyle={{
        paddingBottom: insets.bottom + TAB_BAR_CLEARANCE,
        paddingHorizontal: theme.frame,
        paddingTop: Platform.OS === 'ios' ? space.sm : insets.top + space.md,
      }}
      contentInsetAdjustmentBehavior="automatic"
      data={shown}
      refreshControl={<RefreshControl {...refreshColours} onRefresh={refresh.onRefresh} refreshing={refresh.refreshing} />}
      initialNumToRender={2}
      keyExtractor={(trip) => trip.tripId}
      onScroll={onScroll}
      renderItem={({ item }) => <TripUpdates trip={item} />}
      scrollEventThrottle={16}
      style={{ backgroundColor: theme.color.ground }}
    />
    <StatusBarBackdrop scrollY={scrollY} stops={veilIn(statusVeilRange(gap, rest))} />
    </View>
  );
}
