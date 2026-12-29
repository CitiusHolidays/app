import { space, StatusPill, Text, useAppTheme, useLargeText, useReducedMotion } from '@citius/ui';
import type { FlashListRef, ViewToken } from '@shopify/flash-list';
import { type ReactElement, type ReactNode, useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedFlashList } from '@/components/journeys/animated-list';
import { useScrollY } from '@/components/journeys/top-backdrop';
import type { MapPagerHandle } from '@/components/trip/map-pager';
import type { DayPlan, PlanRow } from '@/features/plan/day-plan';
import { focusOfRow, type PagerFocus, pagerFocus, stopsByDay } from '@/features/plan/stop-pager';
import { dayAndDate } from '@/features/trips/card-text';
import { useI18n } from '@/i18n/i18n';

import { DayBar } from './day-bar';
import { StopCard } from './stop-card';
import { StopPager } from './stop-pager';

/** The bar takes the day of the first row in view as soon as a sliver of it shows. */
const VIEWABILITY = { itemVisiblePercentThreshold: 1 };

/**
 * The whole plan as one virtualised list, so a long day (or a sixty-day tour) mounts only what is
 * on screen: each day's heading, then its stop and hotel cards. It opens on today, or the next day
 * to come, with the sticky day bar above it. `header` is what sits above the first day (the
 * title, the plan's summary).
 *
 * Under the bar, out of the list, the day's map pager (C9b, board picks 16 and 17): the stops of
 * the day at the top of the list, opening on the stop now or the next (23). It follows the list
 * to each new day; a stop tapped in the list, or the bar's next stop, pages it there (to that
 * stop's day first, until the list moves on to another day); a card tapped in it brings its stop
 * into view in the list.
 */
export function DayPlanList({ footer, header, plan }: { footer?: ReactNode; header: ReactElement; plan: DayPlan }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const list = useRef<FlashListRef<PlanRow>>(null);
  const pager = useRef<MapPagerHandle>(null);
  const { onScroll, scrollY } = useScrollY();
  const openRow = plan.open === null ? null : plan.rows[plan.open];
  const firstDay = openRow && openRow.kind === 'day' ? openRow.day : 0;
  // The day at the top of the list, and a stop picked for the pager on another day, which holds until the top day changes.
  const [view, setView] = useState<{ picked: PagerFocus | null; top: number }>({ picked: null, top: firstDay });
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken<PlanRow>[] }) => {
    let top: ViewToken<PlanRow> | null = null;
    for (const token of viewableItems) {
      if (token.index !== null && (top === null || (top.index !== null && token.index < top.index))) top = token;
    }
    const row = top?.item;
    if (row && row.kind !== 'text') {
      const day = row.day;
      setView((current) => (current.top === day ? current : { picked: null, top: day }));
    }
  }, []);
  const days = useMemo(() => stopsByDay(plan), [plan]);
  const todays = useMemo(() => plan.days.map((step) => step.state === 'current'), [plan.days]);
  const focus = view.picked ?? pagerFocus(days, todays, view.top);
  const focusStep = focus ? plan.days[focus.day] : undefined;

  const scrollToRow = useCallback(
    (row: number) => void list.current?.scrollToIndex({ animated: !reduced, index: row, viewOffset: space.md, viewPosition: 0 }),
    [reduced],
  );
  // At a large text size the list keeps at least half the screen: on a short phone that leaves none for the map.
  const large = useLargeText();
  const { height } = useWindowDimensions();
  const mapped = !large || height >= MAP_FROM;
  const showOnPager = useCallback(
    (row: number) => {
      const target = focusOfRow(days, row);
      const step = target ? plan.days[target.day] : undefined;
      if (!target || !step) return;
      // The pager on that day pages there; another day's pager swaps in, opening on the stop.
      if (!pager.current?.show(target.page, step.key)) setView((current) => ({ ...current, picked: target }));
    },
    [days, plan.days],
  );
  const next = plan.next;
  const showNext = useCallback(() => {
    if (!next) return;
    scrollToRow(next.row);
    showOnPager(next.row);
  }, [next, scrollToRow, showOnPager]);
  const renderRow = useCallback(
    ({ index, item }: { index: number; item: PlanRow }) => <Row index={index} onShow={showOnPager} row={item} />,
    [showOnPager],
  );
  return (
    <View style={[styles.fill, { backgroundColor: theme.color.paper }]}>
      <DayBar
        day={plan.days[view.top] ?? null}
        footer={footer}
        next={next}
        onNext={showNext}
        panel={
          mapped && focus && focusStep ? (
            <StopPager day={focus.day} initialIndex={focus.page} onShowRow={scrollToRow} ref={pager} step={focusStep} stops={days[focus.day]!} />
          ) : null
        }
        scrollY={scrollY}
      />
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
        style={{ backgroundColor: theme.color.paper }}
        viewabilityConfig={VIEWABILITY}
      />
    </View>
  );
}

/** The least height of a screen that holds the map over half a screen of list, at a large text size. */
const MAP_FROM = 780;

function rowKey(row: PlanRow) {
  return row.key;
}

/** Day headings, plain stops, the leads (now and next) and text each recycle among their own kind. */
function itemType(row: PlanRow) {
  return row.kind === 'stop' && (row.state === 'now' || row.state === 'next') ? 'lead' : row.kind;
}

function Row({ index, onShow, row }: { index: number; onShow: (row: number) => void; row: PlanRow }) {
  if (row.kind === 'day') return <DayHeading first={index === 0} row={row} />;
  if (row.kind === 'text') {
    return (
      <View style={styles.text}>
        <Text>{row.text}</Text>
      </View>
    );
  }
  return (
    <View style={styles.stop}>
      <StopCard onShow={onShow} row={index} state={row.state} stop={row.stop} />
    </View>
  );
}

/** "Day 3 · Tue, 8 Dec", with a Today pill and the day's own title under it; a day gone by is muted. */
function DayHeading({ first, row }: { first: boolean; row: Extract<PlanRow, { kind: 'day' }> }) {
  const i18n = useI18n();
  const { step } = row;
  const tone = step.state === 'done' ? 'quiet' : 'ink';
  return (
    <View style={[styles.headingBlock, { paddingTop: first ? 0 : space.xl }]}>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={styles.headingText} tone={tone} variant="section">
          {dayAndDate(i18n, step)}
        </Text>
        {step.state === 'current' ? <StatusPill kind="live" label={i18n.t('trip.today')} /> : null}
      </View>
      {step.title ? (
        <Text tone={tone} variant="rowTitle">
          {step.title}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  heading: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  headingBlock: { gap: space.xs, paddingBottom: space.md },
  // A title stretches on its own; here it is centred on its line, beside the pill.
  headingText: { alignSelf: 'center', flexShrink: 1 },
  stop: { paddingBottom: space.sm },
  text: { paddingBottom: space.lg },
});
