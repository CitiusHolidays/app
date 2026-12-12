import { FADE_IN, haptic, space, useAppTheme, useReducedMotion } from '@citius/ui';
import type { FlashListRef } from '@shopify/flash-list';
import { type ReactElement, type Ref, useImperativeHandle, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  LayoutAnimationConfig,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { AnimatedFlashList } from '@/components/journeys/animated-list';

import { onPage, pageAt, releaseCorrection, ringTrack, stopCentres, stopSize, stopTarget, trailingRoom } from './pager-dots';

/** The route's height: the stops and the ring sit on its middle. */
const ROUTE_HEIGHT = 22;
/** How far the ring around the page's stop stands out from the stop. */
const RING_GAP = 4;
/** A stop's touch area reaches 44 pt tall. */
const TARGET_SLOP = { bottom: (44 - ROUTE_HEIGHT) / 2, top: (44 - ROUTE_HEIGHT) / 2 };

/** How a stop on the route looks: happening (Citius orange), the next one (an orange edge), done, or still to come. */
export type RouteStopLook = 'live' | 'next' | 'done' | 'ahead';

export interface RouteStop {
  key: string;
  look: RouteStopLook;
}

export interface MapPagerHandle {
  /**
   * Pages to `page` when the pager on screen is the one keyed `key` (one `selection` when the page
   * changes); false, and nothing moves, when it is another.
   */
  show: (page: number, key: string) => boolean;
}

export interface MapPagerProps<T> {
  /** One card per page. */
  pages: readonly T[];
  pageKey: (page: T) => string;
  renderCard: (page: T, width: number) => ReactElement;
  /** The stops along the route, in order, and the stop each page belongs to. */
  stops: readonly RouteStop[];
  pageStops: readonly number[];
  initialIndex: number;
  /** A new key swaps in a new route and pager (they fade in); the panel stays. */
  bodyKey?: string;
  /** The route read as one line; for a route whose stops are not buttons. */
  routeLabel?: string;
  /** With it, each stop is a button, named by it, that pages to the stop's first page. */
  stopLabel?: (stop: number) => string;
  ref?: Ref<MapPagerHandle>;
}

/** Read once: a worklet takes plain values, not `Platform` itself. */
const OS = Platform.OS;

/**
 * A card pager on the map palette (board picks 16 and 17). The app ships no map and the plans
 * carry no coordinates, so the panel is the palette, not a map: cyan water, mint parks and cream
 * roads drawn as a quiet backdrop, with the stops on a route along the top. Over it, one dark card
 * per page, the next one peeking, snapping card by card.
 *
 * A ring on the route marks the stop of the page on screen and follows the scroll, frame by frame
 * (reduced motion: it moves to the stop once the pager settles). Each time the pager settles on a
 * different page, one `selection` tick, in the frame it settles; a drag back to the same page
 * gives none. Every page, the last too, rests one interval after the one before
 * (`trailingRoom`), so the ring meets each page's stop.
 *
 * The trip's day pager pages through its days; the day plan's pages through one day's stops.
 */
export function MapPager<T>({ bodyKey, ref, ...body }: MapPagerProps<T>) {
  const theme = useAppTheme();
  return (
    <View style={[styles.panel, { backgroundColor: theme.color.mapGround, borderRadius: theme.radius.hero, marginHorizontal: -space.xs }]}>
      <MapBackdrop />
      <LayoutAnimationConfig skipEntering>
        <Animated.View entering={FADE_IN} key={bodyKey} style={styles.body}>
          <PagerBody {...body} handle={ref} id={bodyKey ?? ''} />
        </Animated.View>
      </LayoutAnimationConfig>
    </View>
  );
}

function PagerBody<T>({
  handle,
  id,
  initialIndex,
  pageKey,
  pageStops,
  pages,
  renderCard,
  routeLabel,
  stopLabel,
  stops,
}: Omit<MapPagerProps<T>, 'bodyKey' | 'ref'> & { handle?: Ref<MapPagerHandle>; id: string }) {
  const theme = useAppTheme();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const list = useRef<FlashListRef<T>>(null);
  const column = width - theme.frame * 2;
  const cardWidth = Math.round(column * 0.84);
  const interval = cardWidth + space.md;
  const pageCount = pages.length;
  // The panel is the column, out by `space.xs` each side, until it is laid out.
  const [measured, setMeasured] = useState(0);
  const routeWidth = measured || column + space.xs * 2;
  const size = stopSize(stops.length, column - space.lg);
  const target = stopLabel ? stopTarget(stops.length, routeWidth, theme.frame, size) : size;
  const centres = stopCentres(stops.length, routeWidth, theme.frame, target);
  const { offsets, xs } = ringTrack(pageStops, centres, interval);
  const ring = size + RING_GAP * 2;

  const scrollX = useSharedValue(initialIndex * interval);
  const settled = useSharedValue(initialIndex);
  const settle = (offset: number) => {
    'worklet';
    const page = pageAt(offset, interval, pageCount);
    if (page === settled.get()) return;
    settled.set(page);
    scheduleOnRN(haptic, 'selection');
  };
  // The page a drag began on, so a release turns at most one page from it.
  const begun = useSharedValue(initialIndex);
  const turnTo = (page: number) => list.current?.scrollToOffset({ animated: !reduced, offset: page * interval });
  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: (event) => begun.set(pageAt(event.contentOffset.x, interval, pageCount)),
    onEndDrag: (event) => {
      const x = event.contentOffset.x;
      // Android's snap turns the page for any speed, however slight the drag: a slow nudge goes
      // where the release was heading instead (`releaseCorrection`). Settled first, like `show`.
      const page = releaseCorrection(OS, begun.get(), x, event.velocity?.x ?? 0, interval, pageCount);
      if (page !== null) {
        settle(page * interval);
        scheduleOnRN(turnTo, page);
        return;
      }
      // Let go without a fling, right on a card: no momentum follows, so it has settled here.
      if (onPage(x, interval)) settle(x);
    },
    onMomentumEnd: (event) => settle(event.contentOffset.x),
    onScroll: (event) => scrollX.set(event.contentOffset.x),
  });
  const ringStyle = useAnimatedStyle(() => {
    if (!xs.length) return { opacity: 0 };
    const x = reduced || xs.length < 2 ? (xs[settled.get()] ?? xs[0]!) : interpolate(scrollX.get(), offsets, xs, Extrapolation.CLAMP);
    return { opacity: 1, transform: [{ translateX: x - ring / 2 }] };
  });

  const show = (page: number) => {
    const to = Math.min(pageCount - 1, Math.max(0, page));
    if (to < 0) return;
    // Settled first, so the scroll's own end (where the platform reports one) finds no change.
    if (to !== settled.get()) {
      settled.set(to);
      haptic('selection');
    }
    list.current?.scrollToOffset({ animated: !reduced, offset: to * interval });
  };
  useImperativeHandle(handle, () => ({
    show: (page, key) => {
      if (key !== id) return false;
      show(page);
      return true;
    },
  }));

  return (
    <>
      <View
        accessibilityLabel={stopLabel ? undefined : routeLabel}
        accessible={!stopLabel}
        onLayout={(event) => setMeasured(event.nativeEvent.layout.width)}
        style={[styles.route, { paddingHorizontal: theme.frame }]}
      >
        <View style={[styles.road, { backgroundColor: theme.color.mapRoad }]} />
        <Animated.View
          pointerEvents="none"
          style={[styles.ring, { borderColor: theme.color.dark, borderRadius: ring / 2, height: ring, top: (ROUTE_HEIGHT - ring) / 2, width: ring }, ringStyle]}
        />
        {stops.map((stop, index) => {
          const dot = <StopDot look={stop.look} size={size} />;
          if (!stopLabel) return <View key={stop.key}>{dot}</View>;
          return (
            <Pressable
              accessibilityLabel={stopLabel(index)}
              accessibilityRole="button"
              hitSlop={TARGET_SLOP}
              key={stop.key}
              onPress={() => show(pageStops.indexOf(index))}
              style={[styles.target, { width: target }]}
            >
              {dot}
            </Pressable>
          );
        })}
      </View>
      {/* Open map between the route and the cards, so the panel reads as a map (Direction A). */}
      <View style={styles.open} />
      <AnimatedFlashList
        ItemSeparatorComponent={Gap}
        contentContainerStyle={{ paddingLeft: theme.frame, paddingRight: trailingRoom(routeWidth, theme.frame, cardWidth) }}
        data={pages}
        decelerationRate="fast"
        disableIntervalMomentum
        horizontal
        initialScrollIndex={initialIndex}
        // FlashList scrolls to the page's x plus the list's leading padding (its first item
        // offset), which would open every pager one frame past its page: the card off its inset
        // and the ring that far toward the next stop. Take the padding back off.
        initialScrollIndexParams={{ viewOffset: -theme.frame }}
        keyExtractor={pageKey}
        onScroll={onScroll}
        ref={list}
        renderItem={({ item }) => renderCard(item, cardWidth)}
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}
        snapToAlignment="start"
        snapToInterval={interval}
      />
    </>
  );
}

function StopDot({ look, size }: { look: RouteStopLook; size: number }) {
  const theme = useAppTheme();
  const fill = look === 'live' ? theme.color.live : look === 'done' ? theme.color.mapBlock : theme.color.card;
  const edge = look === 'live' || look === 'next' ? theme.color.live : theme.color.mapBlock;
  return <View style={[styles.stop, { backgroundColor: fill, borderColor: edge, borderRadius: size / 2, height: size, width: size }]} />;
}

function Gap() {
  return <View style={styles.gap} />;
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
  body: { gap: space.md },
  gap: { width: space.md },
  open: { height: 56 },
  panel: { overflow: 'hidden', paddingBottom: space.lg + 4, paddingTop: space.lg },
  park: { borderRadius: 18, height: 84, opacity: 0.85, position: 'absolute', width: 120 },
  river: { borderRadius: 30, height: 34, left: -40, opacity: 0.9, position: 'absolute', right: -40, top: '30%', transform: [{ rotate: '8deg' }] },
  ring: { borderWidth: 2, left: 0, position: 'absolute' },
  road: { height: 4, left: 0, position: 'absolute', right: 0, top: 9 },
  route: { alignItems: 'center', flexDirection: 'row', height: ROUTE_HEIGHT, justifyContent: 'space-between' },
  stop: { borderWidth: 2 },
  street: { bottom: -20, position: 'absolute', top: -20, transform: [{ rotate: '12deg' }], width: 8 },
  target: { alignItems: 'center', height: ROUTE_HEIGHT, justifyContent: 'center' },
});
