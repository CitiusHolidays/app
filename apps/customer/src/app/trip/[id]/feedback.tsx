import { space, useAppTheme } from '@citius/ui';
import { Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RoundBackButton } from '@/components/round-button';
import { NotSaved, TripUnavailable } from '@/components/trip-states';
import { FeedbackScreen } from '@/features/feedback/screen';
import { FeedbackSkeleton } from '@/features/feedback/skeleton';
import { useI18n } from '@/i18n/i18n';
import { useTripData } from '@/specimens/use-seeded-data';

export { ScreenError as ErrorBoundary } from '@/components/error-boundary';

/** How a trip was, asked once it is over: six questions and photos, for the Citius team. */
export default function TripFeedback() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { summary, trip } = useTripData(id);
  if (trip.data === null) return <TripUnavailable />;
  return (
    <>
      {/* The page has its own way back, beside the trip's window. */}
      <Stack.Screen options={{ headerShown: false }} />
      {trip.data ? (
        <FeedbackScreen detail={trip.data} key={trip.data.trip.tripId} />
      ) : trip.status === 'unavailable' ? (
        <View style={{ backgroundColor: theme.color.paper, flex: 1, paddingHorizontal: theme.frame, paddingTop: insets.top + space.sm }}>
          <RoundBackButton onPaper />
          <NotSaved />
        </View>
      ) : (
        <FeedbackSkeleton back={<RoundBackButton onPaper />} label={t('common.loading')} trip={summary} />
      )}
    </>
  );
}
