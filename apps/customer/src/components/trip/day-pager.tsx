import type { ScheduleStep } from '@citius/core/src/schedule';
import { space, Text, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { dayAndDate } from '@/features/trips/card-text';
import { stepTitle } from '@/features/trips/up-next';
import { useI18n } from '@/i18n/i18n';

import { MapPager, type RouteStop } from './map-pager';
import { stopForPage } from './pager-dots';

/**
 * The trip's days as a card pager on the map palette (`MapPager`): the trip's days as stops on the
 * route (today's in Citius orange), and over it one dark card per line of the plan: the day in
 * mono capitals, its first line in the serif, a Today pill, and the rest of the day. It opens on
 * today, or the next day to come.
 */
export function DayPager({ initialIndex, steps }: { initialIndex: number; steps: ScheduleStep[] }) {
  const i18n = useI18n();
  const dated = steps.filter((step) => step.dayLabel);
  const current = dated.findIndex((step) => step.state === 'current');
  const stops = dated.map((step): RouteStop => ({ key: step.key, look: step.state === 'current' ? 'live' : step.state === 'done' ? 'done' : 'ahead' }));
  return (
    <MapPager
      initialIndex={initialIndex}
      pageKey={stepKey}
      pageStops={stopForPage(steps)}
      pages={steps}
      renderCard={renderDayCard}
      routeLabel={current >= 0 ? i18n.t('trip.dayCard', { day: current + 1, total: dated.length }) : undefined}
      stops={stops}
    />
  );
}

function stepKey(step: ScheduleStep) {
  return step.key;
}

function renderDayCard(step: ScheduleStep, width: number) {
  return <DayCard step={step} width={width} />;
}

function DayCard({ step, width }: { step: ScheduleStep; width: number }) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const [, ...rest] = step.text.split('\n');
  const title = stepTitle(step) || (step.date ? i18n.weekday(step.date) : '');
  const kicker = dayAndDate(i18n, step);
  return (
    <View accessible style={[styles.card, { backgroundColor: theme.color.dark, borderRadius: 22, width }]}>
      <Text numberOfLines={1} tone="onDarkMuted" variant="mono">
        {kicker}
      </Text>
      <Text numberOfLines={2} tone="onDark" variant="title">
        {title}
      </Text>
      {step.state === 'current' ? (
        <View style={[styles.today, { backgroundColor: theme.color.darkRaised, borderRadius: theme.radius.chip }]}>
          <View style={[styles.dot, { backgroundColor: theme.color.live }]} />
          <Text tone="onDark" variant="label">
            {i18n.t('trip.today')}
          </Text>
        </View>
      ) : null}
      {rest.length ? (
        <Text numberOfLines={3} tone="onDarkMuted" variant="secondary">
          {rest.join(' ')}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm, minHeight: 196, padding: space.lg + 4 },
  dot: { borderRadius: 4, height: 8, width: 8 },
  today: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 4 },
});
