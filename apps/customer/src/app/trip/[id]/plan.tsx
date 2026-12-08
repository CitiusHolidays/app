import type { TripDetail } from '@citius/backend/customer';
import { useClock, useToday } from '@citius/core/clock';
import { tripSchedule } from '@citius/core/src/schedule';
import { PageTitle, SkeletonReveal, space, Text } from '@citius/ui';
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';

import { Freshness } from '@/components/freshness';
import { Screen } from '@/components/kit';
import { DAY_BAR_GAP } from '@/components/plan/day-bar';
import { DayPlanList } from '@/components/plan/day-plan-list';
import { PlanSkeleton } from '@/components/skeletons';
import { NotSaved, TripUnavailable } from '@/components/trip-states';
import { dayPlan, minuteOfDay } from '@/features/plan/day-plan';
import { useCustomerSession } from '@/features/session/session';
import { tripDates } from '@/features/trips/labels';
import { tripStage } from '@/features/trips/model';
import { useTrip } from '@/features/trips/use-trips';
import { useI18n } from '@/i18n/i18n';

export { ScreenError as ErrorBoundary } from '@/components/error-boundary';

/**
 * The whole programme, day by day, opening on today: each day's stops and hotel as cards (board
 * pick 12), the next stop leading (23), and a bar above that keeps the day and the next stop in
 * sight, with the day's stops as a card pager on the map palette under it (16, 17). It reads the
 * trip pack saved on the phone, so it works offline. The text is Citius's own itinerary, shown as
 * written (it is not translated).
 */
export default function PlanScreen() {
  const i18n = useI18n();
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = useTrip(id);
  const { offline } = useCustomerSession();
  const detail = trip.data;
  if (detail === null) return <TripUnavailable />;
  // The plan crossfades in over its placeholder when it lands after the screen opened (F1).
  return (
    <SkeletonReveal
      loading={!detail && trip.status !== 'unavailable'}
      skeleton={
        <Screen contentInsetAdjustmentBehavior="automatic" tabBar={false}>
          <PlanSkeleton label={i18n.t('common.loading')} />
        </Screen>
      }
      style={REVEAL_FILL}
    >
      {detail ? (
        <Plan detail={detail} offline={offline} savedAt={trip.status === 'live' ? null : trip.savedAt} />
      ) : (
        <Screen contentInsetAdjustmentBehavior="automatic" tabBar={false}>
          <NotSaved />
        </Screen>
      )}
    </SkeletonReveal>
  );
}

/** The placeholder and the plan each fill the screen while they crossfade. */
const REVEAL_FILL = { flex: 1 } as const;

function Plan({ detail, offline, savedAt }: { detail: TripDetail; offline: boolean; savedAt: number | null }) {
  const i18n = useI18n();
  // Days turn over at midnight; the next stop moves on by the minute.
  const today = useToday();
  const minutes = useClock('minute', minuteOfDay);
  const { plan: programme, trip } = detail;
  const content = programme?.content ?? '';
  const start = trip.travelStartDate ?? '';
  const end = trip.travelEndDate ?? '';
  const schedule = useMemo(() => tripSchedule(content, start, end, today), [content, end, start, today]);
  const phase = tripStage(trip, today).phase;
  const plan = useMemo(
    () => dayPlan(schedule.steps, { destination: trip.destination, minutes, phase }),
    [minutes, phase, schedule.steps, trip.destination],
  );
  return (
    <DayPlanList
      footer={<Freshness gap={DAY_BAR_GAP} offline={offline} savedAt={savedAt} />}
      header={
        <View style={{ gap: space.md, paddingBottom: space.xl }}>
          <PageTitle kicker={trip.groupName} meta={tripDates(i18n, trip)} title={programme?.title || trip.destination} />
          {!content.trim() ? <Text tone="muted">{i18n.t('trip.planEmpty')}</Text> : null}
          {schedule.summary ? <Text>{schedule.summary}</Text> : null}
        </View>
      }
      plan={plan}
    />
  );
}
