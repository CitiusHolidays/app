import { FADE_IN, haptic, space, Text, useAppTheme, useReducedMotion } from '@citius/ui';
import type { FlashListRef } from '@shopify/flash-list';
import { type ReactElement, type Ref, useImperativeHandle, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  LayoutAnimationConfig,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { corners } from '@/components/corners';
import { AnimatedFlashList } from '@/components/journeys/animated-list';

import { dottedPath, onPage, pageAt, PIN_BORDER, pinNumberSize, pinSize, releaseCorrection, pageCentres, ringCentre, routeY, stopCentres, stopTarget, trailingRoom } from './pager-dots';

/**
 * The route's height, its curve swinging through it with the pins on it, and what the curve keeps
 * clear above and below, so a pin and its ring stay inside. Low, where the map must leave the room
 * to the list: as tall as a finger needs.
 */
const ROUTE = { low: { height: 44, pad: 17 }, usual: { height: 92, pad: 20 } } as const;
/** The dotted path: dots this far apart along the curve, this big. */
const DOT_SPACING = 9;
const DOT_SIZE = 4;
/** How far the ring around the page's stop stands out from the stop. */
const RING_GAP = 4;

/** How a stop on the route looks: happening (Citius orange), done, or still to come. */
export type RouteStopLook = 'live' | 'done' | 'ahead';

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
  /** A low map: a flatter route close over its cards. */
  low?: boolean;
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
 * carry no coordinates, so the panel is the palette, not a map: blue water, green parks and pale
 * roads drawn as a quiet backdrop, with the stops as numbered pins scattered along a curved route
 * walked in orange dots. Under it, one dark card per page, the next one peeking, snapping card by
 * card.
 *
 * A ring on the route marks the stop of the page on screen and follows the scroll along the curve, frame by frame
 * (reduced motion: it moves to the stop once the pager settles). Each time the pager settles on a
 * different page, one `selection` tick, in the frame it settles; a drag back to the same page
 * gives none. Every page, the last too, rests one interval after the one before
 * (`trailingRoom`), so the ring meets each page's stop.
 *
 * The trip's day pager pages through its days; the day plan's pages through one day's stops.
 */
export function MapPager<T>({ bodyKey, low = false, ref, ...body }: MapPagerProps<T>) {
  const theme = useAppTheme();
  return (
    <View style={[styles.panel, low && styles.lowPanel, { backgroundColor: theme.color.mapGround, borderRadius: theme.radius.card, marginHorizontal: -space.xs }]}>
      <MapBackdrop />
      <LayoutAnimationConfig skipEntering>
        <Animated.View entering={FADE_IN} key={bodyKey} style={low ? styles.lowBody : styles.body}>
          <PagerBody {...body} low={low} handle={ref} id={bodyKey ?? ''} />
        </Animated.View>
      </LayoutAnimationConfig>
    </View>
  );
}

function PagerBody<T>({
  handle,
  id,
  initialIndex,
  low,
  pageKey,
  pageStops,
  pages,
  renderCard,
  routeLabel,
  stopLabel,
  stops,
}: Omit<MapPagerProps<T>, 'bodyKey' | 'ref'> & { handle?: Ref<MapPagerHandle>; id: string }) {
  const theme = useAppTheme();
  const route = low ? ROUTE.low : ROUTE.usual;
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
  const size = pinSize(stops.length, column - space.lg);
  const target = stopLabel ? stopTarget(stops.length, routeWidth, theme.frame, size) : size;
  const centres = stopCentres(stops.length, routeWidth, theme.frame, target);
  const xs = pageCentres(pageStops, centres);
  const ys = xs.map((x) => routeY(x, routeWidth, route.height, route.pad));
  const ring = size + RING_GAP * 2;
  const first = centres[0] ?? 0;
  const last = centres.at(-1) ?? 0;
  // The React Compiler keeps this until the pins or the width change.
  const dots = dottedPath(first, last, (x) => routeY(x, routeWidth, route.height, route.pad), DOT_SPACING);

  const scrollX = useSharedValue(initialIndex * interval);
  const settled = useSharedValue(initialIndex);
  // A finger, or the page turn it or a tap began, is moving the list: only then the ring follows it.
  const moving = useSharedValue(false);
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
    onBeginDrag: (event) => {
      begun.set(pageAt(event.contentOffset.x, interval, pageCount));
      moving.set(true);
    },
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
      if (onPage(x, interval)) {
        settle(x);
        moving.set(false);
      }
    },
    onMomentumEnd: (event) => {
      settle(event.contentOffset.x);
      moving.set(false);
    },
    onScroll: (event) => scrollX.set(event.contentOffset.x),
  });
  const ringStyle = useAnimatedStyle(() => {
    const at = { interval, moving: moving.get() && !reduced, offset: scrollX.get(), page: settled.get() };
    const x = ringCentre({ ...at, centres: xs });
    const y = ringCentre({ ...at, centres: ys });
    if (x === null || y === null) return { opacity: 0 };
    return { opacity: 1, transform: [{ translateX: x - ring / 2 }, { translateY: y - ring / 2 }] };
  });

  const show = (page: number) => {
    const to = Math.min(pageCount - 1, Math.max(0, page));
    if (to < 0) return;
    // Settled first, so the scroll's own end (where the platform reports one) finds no change.
    if (to !== settled.get()) {
      settled.set(to);
      haptic('selection');
      if (!reduced) moving.set(true);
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
        style={[{ height: route.height, paddingHorizontal: theme.frame }]}
      >
        {/* The route: orange dots along the curve from the first stop to the last. */}
        <View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={StyleSheet.absoluteFill} testID="route-path">
          {dots.map((dot) => (
            <View key={dot.x} style={[styles.pathDot, { backgroundColor: theme.color.nowMark, left: dot.x - DOT_SIZE / 2, top: dot.y - DOT_SIZE / 2 }]} />
          ))}
        </View>
        <Animated.View pointerEvents="none" style={[styles.ring, { borderColor: theme.color.ink, borderRadius: ring / 2, height: ring, width: ring }, ringStyle]} />
        {stops.map((stop, index) => {
          const x = centres[index] ?? 0;
          // The whole height of the route, its pin where the curve is: screen readers go by where a
          // button starts, from the top, and buttons scattered along the curve were read 3, 4, 2, 1.
          const place = { left: x - target / 2, paddingTop: routeY(x, routeWidth, route.height, route.pad) - size / 2, width: target };
          const pin = <StopPin look={stop.look} number={index + 1} size={size} />;
          if (!stopLabel) {
            return (
              <View key={stop.key} style={[styles.target, { height: route.height }, place]}>
                {pin}
              </View>
            );
          }
          return (
            <Pressable
              accessibilityLabel={stopLabel(index)}
              accessibilityRole="button"
              key={stop.key}
              onPress={() => show(pageStops.indexOf(index))}
              style={[styles.target, { height: route.height }, place]}
            >
              {pin}
            </Pressable>
          );
        })}
      </View>
      {/* Open map between the route and the cards, so the panel reads as a map (Direction A). */}
      {low ? null : <View style={styles.open} />}
      <AnimatedFlashList
        contentContainerStyle={{ paddingLeft: theme.frame, paddingRight: trailingRoom(routeWidth, theme.frame, interval) }}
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
        // Every page the same width, its gap included, the last too: the list takes the pages it has not
        // drawn to be as wide as those it has, so one narrower page put its later ones short of their place.
        renderItem={({ item }) => <View style={{ paddingRight: space.md }}>{renderCard(item, cardWidth)}</View>}
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}
        snapToAlignment="start"
        snapToInterval={interval}
      />
    </>
  );
}

/**
 * A stop on the route as a numbered pin: happening (filled Citius orange, its number in the
 * orange's dark ink), done (the map's block blue) or still to come.
 */
function StopPin({ look, number, size }: { look: RouteStopLook; number: number; size: number }) {
  const theme = useAppTheme();
  const fill = look === 'live' ? theme.color.nowMark : look === 'done' ? theme.color.mapBlock : theme.color.paper;
  const edge = look === 'live' ? theme.color.nowMark : theme.color.mapBlock;
  const ink = look === 'live' ? theme.color.onNowMark : look === 'done' ? theme.color.quiet : theme.color.ink;
  return (
    <View style={[styles.stop, { backgroundColor: fill, borderColor: edge, borderRadius: size / 2, height: size, width: size }]}>
      <Text allowFontScaling={false} style={[styles.pinNumber, { color: ink, fontSize: pinNumberSize(size) }]} tabular variant="label">
        {String(number)}
      </Text>
    </View>
  );
}

/** The palette as shapes: a river across the panel, two parks and a road grid. Decoration only. */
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
  block: { borderRadius: corners.small, height: 46, opacity: 0.7, position: 'absolute', width: 64 },
  body: { gap: space.md },
  lowBody: { gap: space.sm },
  lowPanel: { paddingBottom: space.sm, paddingTop: space.sm },
  open: { height: space.sm },
  panel: { overflow: 'hidden', paddingBottom: space.lg + 4, paddingTop: space.lg },
  park: { borderRadius: corners.inner, height: 84, opacity: 0.85, position: 'absolute', width: 120 },
  river: { borderRadius: corners.pill, height: 34, left: -40, opacity: 0.9, position: 'absolute', right: -40, top: '30%', transform: [{ rotate: '8deg' }] },
  pathDot: { borderRadius: DOT_SIZE / 2, height: DOT_SIZE, position: 'absolute', width: DOT_SIZE },
  pinNumber: { textAlign: 'center' },
  ring: { borderWidth: 2, left: 0, position: 'absolute', top: 0 },
  stop: { alignItems: 'center', borderWidth: PIN_BORDER, justifyContent: 'center' },
  street: { bottom: -20, position: 'absolute', top: -20, transform: [{ rotate: '12deg' }], width: 8 },
  target: { alignItems: 'center', position: 'absolute', top: 0 },
});
