import type { TripDetail } from '@citius/backend/customer';
import { useClock, useToday } from '@citius/core/clock';
import { PageTitle, SkeletonReveal, space, Text } from '@citius/ui';
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';

import { copyFrom } from '@/components/copy-from';
import { Freshness } from '@/components/freshness';
import { Screen } from '@/components/kit';
import { DAY_BAR_GAP } from '@/components/plan/day-bar';
import { DayPlanList } from '@/components/plan/day-plan-list';
import { usePlacesFirst } from '@/components/plan/use-places-first';
import { PlanSkeleton } from '@/components/skeletons';
import { NotSaved, TripUnavailable } from '@/components/trip-states';
import { hotelLines } from '@/features/map/trip-map';
import { dayPlan, minuteOfDay } from '@/features/plan/day-plan';
import { planSchedule } from '@/features/plan/plan-schedule';
import { groupUnder, tripDates } from '@/features/trips/labels';
import { tripStage } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';
import { useTripData } from '@/specimens/use-seeded-data';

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
  const { offline, trip } = useTripData(id);
  const detail = trip.data;
  const ready = usePlacesFirst(id ?? '', detail);
  if (detail === null) return <TripUnavailable />;
  // The plan crossfades in over its placeholder when it lands after the screen opened (F1).
  return (
    <SkeletonReveal
      loading={detail ? !ready : trip.status !== 'unavailable'}
      skeleton={
        <Screen contentInsetAdjustmentBehavior="automatic" tabBar={false}>
          <PlanSkeleton label={i18n.t('common.loading')} />
        </Screen>
      }
      style={REVEAL_FILL}
    >
      {detail ? (
        <Plan detail={detail} offline={offline} savedAt={copyFrom(trip, offline)} />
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
  const schedule = useMemo(() => planSchedule(programme, trip, today), [programme, today, trip]);
  const phase = tripStage(trip, today).phase;
  const plan = useMemo(
    () => dayPlan(schedule.steps, { destination: trip.destination, minutes, phase }),
    [minutes, phase, schedule.steps, trip.destination],
  );
  return (
    <DayPlanList
      hotels={hotelLines(detail.stays)}
      footer={<Freshness gap={DAY_BAR_GAP} offline={offline} savedAt={savedAt} />}
      header={
        <View style={{ gap: space.md, paddingBottom: space.xl }}>
          <PageTitle kicker={groupUnder(trip.groupName, programme?.title || trip.destination) ?? undefined} meta={tripDates(i18n, trip) ?? undefined} title={programme?.title || trip.destination} />
          {!schedule.published ? <Text tone="quiet">{i18n.t('trip.planEmpty')}</Text> : null}
          {schedule.summary ? <Text>{schedule.summary}</Text> : null}
        </View>
      }
      plan={plan}
    />
  );
}
