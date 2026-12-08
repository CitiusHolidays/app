import type { ScheduleStep } from '@citius/core/src/schedule';
import { haptic, space, Text, useAppTheme } from '@citius/ui';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { AnimatedFlashList } from '@/components/journeys/animated-list';
import { dayAndDate } from '@/features/trips/card-text';
import { stepTitle } from '@/features/trips/up-next';
import { useI18n } from '@/i18n/i18n';

import { onPage, pageAt, stopCentres, stopForPage } from './pager-dots';

/** The route's height: the stops and the ring sit on its middle. */
const ROUTE_HEIGHT = 22;
/** How far the ring around the page's stop stands out from the stop. */
const RING_GAP = 4;

/**
 * Where the ring marking the page on screen sits for each scroll offset: the pages' offsets
 * (clamped to how far the pager can scroll, strictly rising) and their stops' centres.
 */
function ringTrack(pageStops: number[], centres: number[], interval: number, maxOffset: number) {
  const offsets: number[] = [];
  const xs: number[] = [];
  pageStops.forEach((stop, page) => {
    const offset = Math.min(page * interval, maxOffset);
    const x = centres[stop];
    if (x === undefined || (offsets.length && offset <= offsets[offsets.length - 1]!)) return;
    offsets.push(offset);
    xs.push(x);
  });
  return { offsets, xs };
}

/**
 * The day plan as a card pager on the map palette (board picks 16 and 17). The plan carries no
 * places or coordinates and the app ships no map, so the panel is the palette, not a map: cyan
 * water, mint parks and cream roads drawn as a quiet backdrop, with the trip's days as stops on a
 * route along the top (today's in Citius orange). Over it, one dark card per day, the next one
 * peeking: the day in mono capitals, its first line in the serif, a Today pill, and the rest of
 * the day. It opens on today, or the next day to come, and snaps card by card.
 *
 * A ring on the route marks the stop of the day on screen and follows the scroll, frame by frame
 * (reduced motion: it moves to the day once the pager settles). Each time the pager settles on a
 * different day, one `selection` tick, in the frame it settles.
 */
export function DayPager({ initialIndex, steps }: { initialIndex: number; steps: ScheduleStep[] }) {
  const theme = useAppTheme();
  const i18n = useI18n();
  const { width } = useWindowDimensions();
  const column = width - theme.frame * 2;
  const cardWidth = Math.round(column * 0.84);
  const dated = steps.filter((step) => step.dayLabel);
  const current = dated.findIndex((step) => step.state === 'current');
  // A long trip's stops shrink to fit the route, down to a 6pt dot.
  const stop = Math.max(6, Math.min(14, Math.floor((column - space.lg) / Math.max(1, dated.length) / 1.6)));

  const reduced = useReducedMotion();
  const interval = cardWidth + space.md;
  const pageCount = steps.length;
  const [routeWidth, setRouteWidth] = useState(0);
  // The list is as wide as the route; it scrolls until its last card's end meets the panel's.
  const contentWidth = theme.frame * 2 + pageCount * cardWidth + Math.max(0, pageCount - 1) * space.md;
  const pageStops = stopForPage(steps);
  const centres = routeWidth ? stopCentres(dated.length, routeWidth, theme.frame, stop) : [];
  const { offsets, xs } = ringTrack(pageStops, centres, interval, Math.max(0, contentWidth - routeWidth));
  const ring = stop + RING_GAP * 2;

  const scrollX = useSharedValue(initialIndex * interval);
  const settled = useSharedValue(initialIndex);
  const settle = (offset: number) => {
    'worklet';
    const page = pageAt(offset, interval, pageCount);
    if (page === settled.get()) return;
    settled.set(page);
    scheduleOnRN(haptic, 'selection');
  };
  const onScroll = useAnimatedScrollHandler({
    onEndDrag: (event) => {
      // Let go without a fling, right on a card: no momentum follows, so it has settled here.
      if (onPage(event.contentOffset.x, interval)) settle(event.contentOffset.x);
    },
    onMomentumEnd: (event) => settle(event.contentOffset.x),
    onScroll: (event) => scrollX.set(event.contentOffset.x),
  });
  const ringStyle = useAnimatedStyle(() => {
    if (!xs.length) return { opacity: 0 };
    const x = reduced || xs.length < 2 ? (xs[pageStops[settled.get()] ?? 0] ?? xs[0]!) : interpolate(scrollX.get(), offsets, xs, Extrapolation.CLAMP);
    return { opacity: 1, transform: [{ translateX: x - ring / 2 }] };
  });

  return (
    <View style={[styles.panel, { backgroundColor: theme.color.mapGround, borderRadius: theme.radius.hero, marginHorizontal: -space.xs }]}>
      <MapBackdrop />
      <View
        accessible
        accessibilityLabel={current >= 0 ? i18n.t('trip.dayCard', { day: current + 1, total: dated.length }) : undefined}
        onLayout={(event) => setRouteWidth(event.nativeEvent.layout.width)}
        style={[styles.route, { paddingHorizontal: theme.frame }]}
      >
        <View style={[styles.road, { backgroundColor: theme.color.mapRoad }]} />
        <Animated.View
          pointerEvents="none"
          style={[styles.ring, { borderColor: theme.color.dark, borderRadius: ring / 2, height: ring, top: (ROUTE_HEIGHT - ring) / 2, width: ring }, ringStyle]}
        />
        {dated.map((step) => (
          <View
            key={step.key}
            style={[
              styles.stop,
              {
                borderRadius: stop / 2,
                height: stop,
                width: stop,
                backgroundColor: step.state === 'current' ? theme.color.live : step.state === 'done' ? theme.color.mapBlock : theme.color.card,
                borderColor: step.state === 'current' ? theme.color.live : theme.color.mapBlock,
              },
            ]}
          />
        ))}
      </View>
      <AnimatedFlashList
        ItemSeparatorComponent={Gap}
        contentContainerStyle={{ paddingHorizontal: theme.frame }}
        data={steps}
        decelerationRate="fast"
        disableIntervalMomentum
        horizontal
        initialScrollIndex={initialIndex}
        keyExtractor={(step) => step.key}
        onScroll={onScroll}
        renderItem={({ item }) => <DayCard step={item} width={cardWidth} />}
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}
        snapToAlignment="start"
        snapToInterval={cardWidth + space.md}
      />
    </View>
  );
}

function Gap() {
  return <View style={{ width: space.md }} />;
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

/** The palette as shapes: a river across the panel, two parks and a cream road grid. Decoration only. */
function MapBackdrop() {
  const theme = useAppTheme();
  return (
    <View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={StyleSheet.absoluteFill}>
      {[0.18, 0.46, 0.74].map((left) => (
        <View key={left} style={[styles.street, { backgroundColor: theme.color.mapRoad, left: `${left * 100}%` }]} />
      ))}
      <View style={[styles.avenue, { backgroundColor: theme.color.mapRoad }]} />
      <View style={[styles.block, { backgroundColor: theme.color.mapBlock, left: '22%', top: '12%' }]} />
      <View style={[styles.block, { backgroundColor: theme.color.mapBlock, left: '50%', top: '64%' }]} />
      <View style={[styles.park, { backgroundColor: theme.color.mapPark, left: '58%', top: '8%' }]} />
      <View style={[styles.park, { backgroundColor: theme.color.mapPark, height: 70, left: '4%', top: '70%', width: 90 }]} />
      <View style={[styles.river, { backgroundColor: theme.color.mapWater }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  avenue: { height: 10, left: -20, position: 'absolute', right: -20, top: '58%', transform: [{ rotate: '-6deg' }] },
  block: { borderRadius: 4, height: 46, opacity: 0.7, position: 'absolute', width: 64 },
  card: { gap: space.sm, minHeight: 196, padding: space.lg + 4 },
  dot: { borderRadius: 4, height: 8, width: 8 },
  panel: { gap: space.md, overflow: 'hidden', paddingBottom: space.lg + 4, paddingTop: space.lg },
  park: { borderRadius: 18, height: 84, opacity: 0.85, position: 'absolute', width: 120 },
  river: { borderRadius: 30, height: 34, left: -40, opacity: 0.9, position: 'absolute', right: -40, top: '30%', transform: [{ rotate: '8deg' }] },
  ring: { borderWidth: 2, left: 0, position: 'absolute' },
  road: { height: 4, left: 0, position: 'absolute', right: 0, top: 9 },
  route: { alignItems: 'center', flexDirection: 'row', height: ROUTE_HEIGHT, justifyContent: 'space-between' },
  stop: { borderWidth: 2 },
  street: { bottom: -20, position: 'absolute', top: -20, transform: [{ rotate: '12deg' }], width: 8 },
  today: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 4 },
});
