import type { ScheduleStep } from '@citius/core/src/schedule';
import { PressableScale, space, Text, useAppTheme, useDarkGlass } from '@citius/ui';
import { type Ref, useCallback } from 'react';
import { StyleSheet, View } from 'react-native';

import { corners } from '@/components/corners';
import { MapPager, type MapPagerHandle, type RouteStopLook } from '@/components/trip/map-pager';
import type { StopState } from '@/features/plan/day-plan';
import type { PagerStop } from '@/features/plan/stop-pager';
import { useI18n } from '@/i18n/i18n';

const LOOK: Record<StopState, RouteStopLook> = { ahead: 'ahead', done: 'done', next: 'ahead', now: 'live' };

/**
 * One day's stops on the map palette (board picks 16 and 17): a stop on the route for each stop
 * of the day, the one happening now in Citius orange (23), and a navy card
 * per stop to page through. A stop on the route pages to its card; a card shows its stop in the
 * list below. `day` is the day's place in the plan, `step` the day itself.
 */
export function StopPager({
  day,
  initialIndex,
  onShowRow,
  ref,
  step,
  stops,
}: {
  day: number;
  initialIndex: number;
  onShowRow: (row: number) => void;
  ref?: Ref<MapPagerHandle>;
  step: ScheduleStep;
  stops: readonly PagerStop[];
}) {
  const { t } = useI18n();
  const dayName = t('plan.day', { day: day + 1 });
  const renderCard = useCallback(
    (stop: PagerStop, width: number) => <StopPagerCard dayName={dayName} onShowRow={onShowRow} stop={stop} width={width} />,
    [dayName, onShowRow],
  );
  const stopLabel = (index: number) => t('plan.stopOf', { place: stops[index]?.stop.place ?? '', stop: index + 1, total: stops.length });
  return (
    <MapPager
      bodyKey={step.key}
      initialIndex={initialIndex}
      pageKey={pagerStopKey}
      pageStops={stops.map((_, index) => index)}
      pages={stops}
      ref={ref}
      renderCard={renderCard}
      stopLabel={stopLabel}
      stops={stops.map((stop) => ({ key: stop.stop.key, look: LOOK[stop.state] }))}
    />
  );
}

function pagerStopKey(stop: PagerStop) {
  return stop.stop.key;
}

/** The place in the serif, "Day 3 · 09:30–13:00", Now or Up next, and the office's note. */
function StopPagerCard({ dayName, onShowRow, stop, width }: { dayName: string; onShowRow: (row: number) => void; stop: PagerStop; width: number }) {
  const theme = useAppTheme();
  const { t } = useI18n();
  const { state } = stop;
  const lead = state === 'now' || state === 'next';
  const done = state === 'done';
  const glass = useDarkGlass();
  return (
    <PressableScale
      accessibilityHint={t('plan.showNext')}
      accessibilityRole="button"
      onPress={() => onShowRow(stop.row)}
      style={[glass, styles.card, { width }]}
    >
      <Text numberOfLines={2} tone={done ? 'onNavyQuiet' : 'onNavy'} variant="section">
        {stop.stop.place}
      </Text>
      <Text numberOfLines={1} tabular tone="onNavyQuiet" variant="meta">
        {[dayName, stop.stop.time].filter(Boolean).join(' · ')}
      </Text>
      {lead ? (
        <View style={[styles.pill, { backgroundColor: theme.color.light, borderRadius: theme.radius.pill }]}>
          <View style={[styles.dot, state === 'now' ? { backgroundColor: theme.color.nowMark } : { borderColor: theme.color.nowMark, borderWidth: 2 }]} />
          <Text style={{ color: theme.color.nowOnLight }} variant="label">
            {t(state === 'now' ? 'plan.now' : 'trip.upNext')}
          </Text>
        </View>
      ) : null}
      {stop.stop.note ? (
        <Text numberOfLines={lead ? 1 : 2} tone="onNavyQuiet" variant="secondary">
          {stop.stop.note}
        </Text>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm, minHeight: 148 },
  dot: { borderRadius: corners.pill, height: 8, width: 8 },
  pill: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 4 },
});
