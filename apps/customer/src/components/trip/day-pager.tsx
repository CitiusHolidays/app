import type { ScheduleStep } from '@citius/core/src/schedule';
import { DarkGlass, space, Text, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { corners } from '@/components/corners';
import { dayAndDate } from '@/features/trips/card-text';
import { stepTitle } from '@/features/trips/up-next';
import { useI18n } from '@/i18n/i18n';

import { MapPager, type RouteStop } from './map-pager';
import { stopForPage } from './pager-dots';

/**
 * The trip's days as a card pager on the map palette (`MapPager`): the trip's days as stops on the
 * route (today's in Citius orange), and over it one navy card per line of the plan
 * (Direction A): its first line in the serif, the day and date in small, a bright Today pill, and
 * the rest of the day. It opens on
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
    <DarkGlass accessible style={[styles.card, { width }]}>
      <Text numberOfLines={2} tone="onNavy" variant="section">
        {title}
      </Text>
      {/* The day and its date, with Today beside them on the same line (it wraps under at a large size). */}
      <View style={styles.dayLine}>
        <Text numberOfLines={1} style={styles.shrink} tone="onNavyQuiet" variant="meta">
          {kicker}
        </Text>
        {step.state === 'current' ? (
          <View style={[styles.today, { backgroundColor: theme.color.light, borderRadius: theme.radius.pill }]} testID="day-today">
            <View style={[styles.dot, { backgroundColor: theme.color.nowMark }]} />
            <Text style={{ color: theme.color.nowOnLight }} variant="label">
              {i18n.t('trip.today')}
            </Text>
          </View>
        ) : null}
      </View>
      {rest.length ? (
        <Text numberOfLines={2} tone="onNavyQuiet" variant="secondary">
          {rest.join(' ')}
        </Text>
      ) : null}
    </DarkGlass>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm, minHeight: 150 },
  dayLine: { alignItems: 'center', columnGap: space.sm, flexDirection: 'row', flexWrap: 'wrap', rowGap: space.xs },
  dot: { borderRadius: corners.pill, height: 8, width: 8 },
  shrink: { flexShrink: 1 },
  today: { alignItems: 'center', flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 4 },
});
