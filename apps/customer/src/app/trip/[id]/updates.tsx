import { SkeletonReveal, space, useAppTheme } from '@citius/ui';
import { FlashList } from '@shopify/flash-list';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Freshness } from '@/components/freshness';
import { NotSaved, TripUnavailable } from '@/components/trip-states';
import { ThreadSkeleton, UpdateMessage, UpdatesEmpty } from '@/components/updates/thread';
import { useCustomerSession } from '@/features/session/session';
import { threadOf } from '@/features/trips/thread';
import { useTrip } from '@/features/trips/use-trips';
import { useI18n } from '@/i18n/i18n';

export { ScreenError as ErrorBoundary } from '@/components/error-boundary';

/** A thread keeps its place when a message arrives at the foot, and follows it there if the reader is near the end. */
const KEEP_AT_FOOT = { autoscrollToBottomThreshold: 0.2, startRenderingFromBottom: true } as const;

/**
 * Every message the tour managers and the office sent to this traveller (or their children), as a
 * thread: it opens at the newest, at the foot, and older ones are above. The same message, placeholder
 * and empty state as the Updates tab. Virtualised, so a long trip's thread mounts only what is on screen.
 */
export default function TripUpdates() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = useTrip(id);
  const { offline } = useCustomerSession();
  const announcements = trip.data?.announcements;
  const thread = useMemo(() => threadOf(announcements ?? []), [announcements]);
  if (trip.data === null) return <TripUnavailable />;
  return (
    <FlashList
      ListEmptyComponent={
        // The messages are rows of a virtualized list and never animate; the placeholder fades out from over them (F1).
        <SkeletonReveal loading={trip.status === 'loading'} skeleton={<ThreadSkeleton label={t('common.loading')} />}>
          {trip.status === 'unavailable' ? <NotSaved /> : <UpdatesEmpty text={t('trip.noUpdates')} />}
        </SkeletonReveal>
      }
      ListHeaderComponent={
        <View style={{ paddingBottom: space.sm }}>
          {/* Opened from the Updates tab, which lists several trips: the title says which one. */}
          <Stack.Screen options={trip.data ? { title: trip.data.trip.destination } : {}} />
          {trip.status === 'unavailable' ? null : <Freshness offline={offline} savedAt={trip.status === 'live' ? null : trip.savedAt} />}
        </View>
      }
      contentContainerStyle={{ paddingBottom: insets.bottom + space.xl, paddingHorizontal: theme.frame, paddingTop: space.lg }}
      contentInsetAdjustmentBehavior="automatic"
      data={thread}
      keyExtractor={(message) => message.announcement.id}
      maintainVisibleContentPosition={KEEP_AT_FOOT}
      renderItem={({ item }) => <UpdateMessage message={item} />}
      style={{ backgroundColor: theme.color.ground }}
    />
  );
}
