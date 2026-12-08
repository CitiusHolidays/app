import type { TripSummary } from '@citius/backend/customer';
import { useToday } from '@citius/core/clock';
import { ARRIVE, PageTitle, SectionTitle, SkeletonReveal, space, TAB_BAR_CLEARANCE, Text, useAppTheme, useSkeletonSeen } from '@citius/ui';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { type FlatList, Platform, RefreshControl, View } from 'react-native';
import Animated, { useAnimatedReaction, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { StatusBarBackdrop, useScrollY } from '@/components/journeys/top-backdrop';
import { useRefreshColours } from '@/components/refresh-colours';
import { statusVeilRange, tabScrollRest, veilIn } from '@/components/status-veil';
import { tripDates } from '@/features/trips/labels';
import { NotSaved } from '@/components/trip-states';
import { Freshness } from '@/components/freshness';
import { NewUpdatePill } from '@/components/updates/new-update-pill';
import { ThreadSkeleton, UpdateMessage, UpdatesEmpty, UpdatesSkeleton } from '@/components/updates/thread';
import { useCustomerSession } from '@/features/session/session';
import { splitTrips } from '@/features/trips/model';
import { threadOf } from '@/features/trips/thread';
import { useTrip, useTrips } from '@/features/trips/use-trips';
import { useI18n } from '@/i18n/i18n';
import { usePullRefresh } from '@/lib/use-pull-refresh';

/** At most this many trips feed the tab: the ones under way or coming up (`useTripDetails` reads each). */
const MAX_TRIPS = 4;
/** How far down the list must be for a new message to land out of sight, so the pill offers the way up. */
const SCROLLED_AWAY = 160;
/** The latest messages shown per trip; "See all" opens the rest. */
const SHOWN_PER_TRIP = 5;

/**
 * One trip's latest messages, as the foot of its thread; "See all" opens the whole thread. It
 * fades in once when the trip list lands in place of a skeleton someone saw (`arrive`, E11); its
 * messages crossfade in over their own placeholder.
 */
function TripUpdates({ arrive, detail, trip }: { arrive: boolean; detail: TripDetailResult; trip: TripSummary }) {
  const i18n = useI18n();
  const all = detail.data?.announcements ?? [];
  // The newest few (the trip holds them newest first), drawn as a thread reads: oldest of them on top.
  const thread = threadOf(all.slice(0, SHOWN_PER_TRIP));
  return (
    <Animated.View entering={arrive ? ARRIVE : undefined} style={{ gap: space.sm }}>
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
        <SkeletonReveal loading={detail.status === 'loading'} skeleton={<ThreadSkeleton label={i18n.t('common.loading')} />}>
          {detail.status === 'unavailable' ? <NotSaved /> : null}
          {(detail.status === 'live' || detail.status === 'saved') && thread.length === 0 ? <UpdatesEmpty text={i18n.t('trip.noUpdates')} /> : null}
          {thread.map((message) => (
            <UpdateMessage key={message.announcement.id} message={message} />
          ))}
        </SkeletonReveal>
      </View>
    </Animated.View>
  );
}

type TripDetailResult = ReturnType<typeof useTrip>;

/**
 * The detail of each trip on the tab, read here rather than in each section so the screen sees a
 * message land. Hooks cannot run in a loop, so one call per place, `MAX_TRIPS` of them; a place
 * with no trip asks for nothing. Convex shares each subscription with the trip's own screens.
 */
function useTripDetails(shown: TripSummary[]): TripDetailResult[] {
  const first = useTrip(shown[0]?.tripId);
  const second = useTrip(shown[1]?.tripId);
  const third = useTrip(shown[2]?.tripId);
  const fourth = useTrip(shown[3]?.tripId);
  return [first, second, third, fourth];
}

/**
 * The "New update" pill (F11): up when a newer message lands while the list is scrolled down past
 * `SCROLLED_AWAY`, gone when the reader is back near the top, by scrolling or by tapping it. A
 * message landing in sight brings nothing. Decided in render from the newest message on the tab and
 * whether the list is away from the top, which the UI thread reports only as it crosses.
 */
function useNewUpdatePill(scrollY: ReturnType<typeof useScrollY>['scrollY'], rest: number, newest: number) {
  const [away, setAway] = useState(false);
  useAnimatedReaction(
    () => scrollY.get() - rest > SCROLLED_AWAY,
    (now, was) => {
      if (now !== was) scheduleOnRN(setAway, now);
    },
    [rest]
  );
  const [seen, setSeen] = useState(newest);
  const [waiting, setWaiting] = useState(false);
  if (newest !== seen) {
    setSeen(newest);
    if (newest > seen && away) setWaiting(true);
  }
  if (waiting && !away) setWaiting(false);
  return { hide: () => setWaiting(false), shown: waiting && away };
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
  const reduced = useReducedMotion();
  // No header bar: the list scrolls up under the clock, so the ground's veil comes in behind it.
  const { onScroll, scrollY } = useScrollY();
  const { gap, rest } = tabScrollRest(Platform.OS, insets.top, space.sm, space.md);
  const loading = trips.status === 'loading';
  // The trips fade in once if they replace a skeleton that showed; a quick or saved answer is simply there.
  const arrive = useSkeletonSeen(loading);
  const list = useRef<FlatList<TripSummary>>(null);
  const details = useTripDetails(shown);
  const newest = Math.max(0, ...details.map((detail) => detail.data?.announcements[0]?.sharedAt ?? 0));
  const pill = useNewUpdatePill(scrollY, rest, newest);
  const toTop = () => {
    pill.hide();
    list.current?.scrollToOffset({ animated: !reduced, offset: rest });
  };
  return (
    <View style={{ backgroundColor: theme.color.ground, flex: 1 }}>
    <Animated.FlatList
      ItemSeparatorComponent={() => <View style={{ height: space.xl }} />}
      ListEmptyComponent={
        <SkeletonReveal loading={loading} skeleton={<UpdatesSkeleton label={t('common.loading')} />}>
          {trips.status === 'unavailable' ? <NotSaved /> : <UpdatesEmpty text={t('updates.empty')} />}
        </SkeletonReveal>
      }
      ListHeaderComponent={
        <View style={{ gap: space.lg + 4, paddingBottom: space.lg + 4 }}>
          <PageTitle title={t('updates.title')} />
          {trips.status === 'unavailable' ? null : <Freshness gap={space.lg + 4} offline={offline} savedAt={trips.status === 'live' ? null : trips.savedAt} />}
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
      ref={list}
      extraData={details}
      renderItem={({ index, item }) => {
        const detail = details[index];
        return detail ? <TripUpdates arrive={arrive} detail={detail} trip={item} /> : null;
      }}
      scrollEventThrottle={16}
      style={{ backgroundColor: theme.color.ground }}
    />
    <StatusBarBackdrop scrollY={scrollY} stops={veilIn(statusVeilRange(gap, rest))} />
    {pill.shown ? <NewUpdatePill onPress={toTop} top={insets.top + space.sm} /> : null}
    </View>
  );
}
