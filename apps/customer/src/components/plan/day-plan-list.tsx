import { space, StatusPill, Text, useAppTheme } from '@citius/ui';
import type { FlashListRef, ViewToken } from '@shopify/flash-list';
import { type ReactElement, type ReactNode, useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedFlashList } from '@/components/journeys/animated-list';
import { useScrollY } from '@/components/journeys/top-backdrop';
import type { DayPlan, PlanRow } from '@/features/plan/day-plan';
import { dayAndDate } from '@/features/trips/card-text';
import { useI18n } from '@/i18n/i18n';

import { DayBar } from './day-bar';
import { StopCard } from './stop-card';

/** The bar takes the day of the first row in view as soon as a sliver of it shows. */
const VIEWABILITY = { itemVisiblePercentThreshold: 1 };

/**
 * The whole plan as one virtualised list, so a long day (or a sixty-day tour) mounts only what is
 * on screen: each day's heading, then its stop and hotel cards. It opens on today, or the next day
 * to come, with the sticky day bar above it. `header` is what sits above the first day (the
 * title, the plan's summary); C9b puts the map and its card pager there.
 */
export function DayPlanList({ footer, header, plan }: { footer?: ReactNode; header: ReactElement; plan: DayPlan }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const list = useRef<FlashListRef<PlanRow>>(null);
  const { onScroll, scrollY } = useScrollY();
  const openRow = plan.open === null ? null : plan.rows[plan.open];
  const firstDay = openRow && openRow.kind === 'day' ? openRow.day : 0;
  const [topDay, setTopDay] = useState(firstDay);
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken<PlanRow>[] }) => {
    let top: ViewToken<PlanRow> | null = null;
    for (const token of viewableItems) {
      if (token.index !== null && (top === null || (top.index !== null && token.index < top.index))) top = token;
    }
    const row = top?.item;
    if (row && row.kind !== 'text') setTopDay(row.day);
  }, []);
  const next = plan.next;
  const showNext = useCallback(() => {
    if (!next) return;
    void list.current?.scrollToIndex({ animated: !reduced, index: next.row, viewOffset: space.md, viewPosition: 0 });
  }, [next, reduced]);
  return (
    <View style={[styles.fill, { backgroundColor: theme.color.ground }]}>
      <DayBar day={plan.days[topDay] ?? null} footer={footer} next={next} onNext={showNext} scrollY={scrollY} />
      <AnimatedFlashList
        ListHeaderComponent={header}
        contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl, paddingHorizontal: theme.frame, paddingTop: space.lg }}
        contentInsetAdjustmentBehavior="never"
        data={plan.rows}
        getItemType={itemType}
        initialScrollIndex={plan.open ?? undefined}
        keyExtractor={rowKey}
        onScroll={onScroll}
        onViewableItemsChanged={onViewableItemsChanged}
        ref={list}
        renderItem={renderRow}
        scrollEventThrottle={16}
        style={{ backgroundColor: theme.color.ground }}
        viewabilityConfig={VIEWABILITY}
      />
    </View>
  );
}

function rowKey(row: PlanRow) {
  return row.key;
}

/** Day headings, plain stops, the leads (now and next) and text each recycle among their own kind. */
function itemType(row: PlanRow) {
  return row.kind === 'stop' && (row.state === 'now' || row.state === 'next') ? 'lead' : row.kind;
}

function renderRow({ index, item }: { index: number; item: PlanRow }) {
  if (item.kind === 'day') return <DayHeading first={index === 0} row={item} />;
  if (item.kind === 'text') {
    return (
      <View style={styles.text}>
        <Text>{item.text}</Text>
      </View>
    );
  }
  return (
    <View style={styles.stop}>
      <StopCard state={item.state} stop={item.stop} />
    </View>
  );
}

/** "Day 3 · Tue, 8 Dec", with a Today pill; a day gone by is muted. */
function DayHeading({ first, row }: { first: boolean; row: Extract<PlanRow, { kind: 'day' }> }) {
  const i18n = useI18n();
  const { step } = row;
  return (
    <View style={[styles.heading, { paddingTop: first ? 0 : space.xl }]}>
      <Text accessibilityRole="header" style={styles.headingText} tone={step.state === 'done' ? 'muted' : 'ink'} variant="section">
        {dayAndDate(i18n, step)}
      </Text>
      {step.state === 'current' ? <StatusPill kind="live" label={i18n.t('trip.today')} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  heading: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingBottom: space.md },
  headingText: { flexShrink: 1 },
  stop: { paddingBottom: space.sm },
  text: { paddingBottom: space.lg },
});
