import { space, StatusPill, Text, useAppTheme, useLargeText, useReducedMotion } from '@citius/ui';
import type { FlashListRef, ViewToken } from '@shopify/flash-list';
import { useLocalSearchParams } from 'expo-router';
import { type ReactElement, type ReactNode, useCallback, useMemo, useReducer, useRef, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedFlashList } from '@/components/journeys/animated-list';
import type { MapPagerHandle } from '@/components/trip/map-pager';
import { MAP_BUILT } from '@/features/map/map-built';
import { NO_PLACES, type TripPlaces, townSaid } from '@/features/map/trip-map';
import { type TripMap, useTripMap, useTripPlaces } from '@/features/map/use-trip-map';
import type { DayPlan, PlanRow } from '@/features/plan/day-plan';
import { focusOfRow, pagerFocus, stopsByDay } from '@/features/plan/stop-pager';
import { moveTop, openedOn, type TopChange, topDay, type TopDay } from '@/features/plan/top-day';
import { dayAndDate } from '@/features/trips/card-text';
import { useI18n } from '@/i18n/i18n';

import { DayBar } from './day-bar';
import { StopCard } from './stop-card';
import { StopPager } from './stop-pager';
import { useListEnd } from './use-list-end';

/** The bar takes the day of the first row in view as soon as a sliver of it shows. */
const VIEWABILITY = { itemVisiblePercentThreshold: 1 };

/**
 * The whole plan as one virtualised list, so a long day (or a sixty-day tour) mounts only what is
 * on screen: each day's heading, then its stop and hotel cards. It opens on today, or the next day
 * to come, with the sticky day bar above it. Under the last day is room for it to come to the top too,
 * up to half a screen (`useTail`); a day too short for that is the bar's day at the end of the scroll
 * all the same (`top-day.ts`). `header` is what sits above the first day (the title, the plan's summary).
 *
 * Under the bar, out of the list, the day's map pager (C9b, board picks 16 and 17): the stops of
 * the day at the top of the list, opening on the stop now or the next (23). It follows the list
 * to each new day; a stop tapped in the list, or the bar's next stop, pages it there (to that
 * stop's day first, until the list moves on to another day); a card tapped in it brings its stop
 * into view in the list.
 */
export function DayPlanList(props: DayPlanListProps) {
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!id) return <PlanList {...props} known map={null} places={NO_PLACES} />;
  return MAP_BUILT ? <MappedList {...props} tripId={id} /> : <UnmappedList {...props} tripId={id} />;
}

interface DayPlanListProps {
  footer?: ReactNode;
  header: ReactElement;
  /** What the hotels say of where the trip is (`hotelLines`). */
  hotels?: string;
  plan: DayPlan;
}

function MappedList({ hotels = '', tripId, ...props }: DayPlanListProps & { tripId: string }) {
  const { days, destination } = props.plan;
  const map = useTripMap({ destination, hotels, tripId }, days);
  return <PlanList {...props} known={map.known} map={map} places={map.places} />;
}

/** The map buttons go by the stops' towns in a build without the map too. */
function UnmappedList({ hotels = '', tripId, ...props }: DayPlanListProps & { tripId: string }) {
  const { days, destination } = props.plan;
  return <PlanList {...props} map={null} {...useTripPlaces({ destination, hotels, tripId }, days)} />;
}

function PlanList({ footer, header, known, map, places, plan }: DayPlanListProps & { known: boolean; map: TripMap | null; places: TripPlaces }) {
  const theme = useAppTheme();
  // The plan waits for its towns (`usePlacesFirst`). Should they take longer, every card keeps the place of a map button for that visit, and nothing moves.
  const [holds] = useState(() => !known);
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const list = useRef<FlashListRef<PlanRow>>(null);
  const pager = useRef<MapPagerHandle>(null);
  const openRow = plan.open === null ? null : plan.rows[plan.open];
  const firstDay = openRow && openRow.kind === 'day' ? openRow.day : 0;
  const lastDay = plan.days.length - 1;
  const [view, tell] = useReducer((now: TopDay, change: TopChange) => moveTop(now, change, lastDay), firstDay, openedOn);
  const top = topDay(view, lastDay);
  const onEnd = useCallback((end: boolean, back: boolean) => tell(end ? { kind: 'end' } : { back, kind: 'left' }), []);
  const onHeld = useCallback(() => tell({ kind: 'held' }), []);
  const onFits = useCallback((fits: boolean) => tell({ fits, kind: 'fits' }), []);
  const { onContentSizeChange, onLayout: onEndLayout, onScroll, scrollY } = useListEnd(onEnd, onFits);
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken<PlanRow>[] }) => {
    let first: ViewToken<PlanRow> | null = null;
    for (const token of viewableItems) {
      if (token.index !== null && (first === null || (first.index !== null && token.index < first.index))) first = token;
    }
    const row = first?.item;
    if (row && row.kind !== 'text') tell({ day: row.day, kind: 'seen' });
  }, []);
  const days = useMemo(() => stopsByDay(plan), [plan]);
  const every = useMemo(() => days.flat(), [days]);
  const todays = useMemo(() => plan.days.map((step) => step.state === 'current'), [plan.days]);
  const { onListLayout, onRowLayout, tail } = useTail(plan, insets.bottom + space.xxl);
  const onLayout = (event: LayoutChangeEvent) => {
    onListLayout(event);
    onEndLayout(event);
  };
  const focus = view.picked ?? pagerFocus(days, todays, top);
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
      // The pager on that day pages there; another day's pager swaps in, opening on the stop. The bar names the day too.
      pager.current?.show(target.page, step.key);
      tell({ focus: target, kind: 'picked' });
    },
    [days, plan.days],
  );
  const sendTo = useCallback(
    (row: number) => {
      const target = focusOfRow(days, row);
      if (target) tell({ focus: target, kind: 'sent' });
      scrollToRow(row);
    },
    [days, scrollToRow],
  );
  const next = plan.next;
  const showNext = useCallback(() => {
    if (!next) return;
    showOnPager(next.row);
    sendTo(next.row);
  }, [next, sendTo, showOnPager]);
  const lastRow = plan.rows.length - 1;
  const renderRow = useCallback(
    ({ index, item }: { index: number; item: PlanRow }) => {
      const row = <Row holds={holds} index={index} onShow={showOnPager} places={places} row={item} />;
      if (index !== lastRow && (item.kind === 'text' || item.day !== lastDay)) return row;
      return (
        <>
          {/* A view of its own for each row: one the list uses again at the same height would not say how high it is. */}
          <View key={item.key} onLayout={(event) => onRowLayout(item.key, event.nativeEvent.layout.height)} testID={`last-day ${index}`}>
            {row}
          </View>
          {index === lastRow ? <View style={{ height: tail }} testID="plan-tail" /> : null}
        </>
      );
    },
    [holds, lastDay, lastRow, onRowLayout, places, showOnPager, tail],
  );
  return (
    <View style={[styles.fill, { backgroundColor: theme.color.paper }]}>
      <DayBar
        day={plan.days[view.picked?.day ?? top] ?? null}
        footer={footer}
        next={next}
        onNext={showNext}
        panel={
          mapped && focus && focusStep ? (
            <StopPager day={focus.day} every={every} initialIndex={focus.page} map={map} onShowRow={sendTo} ref={pager} step={focusStep} stops={days[focus.day]!} />
          ) : null
        }
        scrollY={scrollY}
      />
      <AnimatedFlashList
        ListHeaderComponent={header}
        contentContainerStyle={{ paddingHorizontal: theme.frame, paddingTop: space.lg }}
        contentInsetAdjustmentBehavior="never"
        data={plan.rows}
        getItemType={itemType}
        initialScrollIndex={plan.open ?? undefined}
        keyExtractor={rowKey}
        onContentSizeChange={onContentSizeChange}
        onLayout={onLayout}
        onScroll={onScroll}
        onScrollBeginDrag={onHeld}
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

/**
 * The room under the last row: `least`, or as much more as the last day needs to stand at the top of the list with nothing
 * of the day before it in sight, up to half a screen: more looks like a page that did not load. It is part of the last
 * row, for the list takes only its rows for its length, and goes no further than that when it is sent to one. Until the
 * last day is measured there is room to spare, so that the list can open on it.
 */
function useTail({ days, rows }: DayPlan, least: number) {
  const window = useWindowDimensions();
  const [list, setList] = useState<number | null>(null);
  const [heights, setHeights] = useState<Readonly<Record<string, number>>>({});
  const onListLayout = useCallback((event: LayoutChangeEvent) => setList(event.nativeEvent.layout.height), []);
  const onRowLayout = useCallback((key: string, height: number) => setHeights((now) => (now[key] === height ? now : { ...now, [key]: height })), []);
  const last = days.length - 1;
  const tall = rows.reduce((sum, row) => (row.kind !== 'text' && row.day === last ? sum + (heights[row.key] ?? 0) : sum), 0);
  // One more: a row counts as in sight for a fraction of a point.
  return { onListLayout, onRowLayout, tail: Math.min(Math.floor(window.height / 2), Math.max(least, Math.ceil((list ?? window.height) - tall) + 1)) };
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

function Row({ holds, index, onShow, places, row }: { holds: boolean; index: number; onShow: (row: number) => void; places: TripPlaces; row: PlanRow }) {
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
      <StopCard at={townSaid(row.stop, places)} holds={holds} onShow={onShow} row={index} state={row.state} stop={row.stop} />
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
