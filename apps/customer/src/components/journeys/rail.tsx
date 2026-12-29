import type { TripSummary } from '@citius/backend/customer';
import { perfMark } from '@citius/core/perf';
import { PressableScale, useAppTheme, useLargeText } from '@citius/ui';
import { type ComponentProps, type ComponentRef, type ReactNode, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { DestinationCover } from '@/components/destination-cover';
import { tripTimingText } from '@/features/trips/card-text';
import { tripSpoken } from '@/features/trips/labels';
import { useI18n } from '@/i18n/i18n';

import { AnimatedFlatList } from './animated-list';
import { type CardOpen, useCardOpen } from './card-open';
import { FirstViewportRise } from './first-viewport';
import { journeysMoved } from './flight';
import type { RowFoot } from './row-foot';
import { shadeUp, viewHeight } from './shade';
import { firstLarge, nextNameOpacity, windowDraws, windowSizes, wordsAt, wordsOpacity } from './sizes';
import { TripWindow, WallWindow } from './trip-window';
import { GLASS, type WindowSize } from './window-art';
import { NextWords, TripWords } from './window-words';

function markLeadCoverSharp() {
  perfMark('customer', 'lead-cover-sharp');
}

/** How tall a trip's words are. `first` is read as they appear, and gives way to any height the phone has laid out. */
type OnHeight = (tripId: string, height: number, first?: boolean) => void;

/** A trip's words under its window, seen and touched while it is at the front. Its window's own label says all of this. */
function BayWords({ at, index, last, now, onHeight, onPress, onPressIn, touched, trip }: { at: SharedValue<number>; index: number; last: boolean; now: number; onHeight: OnHeight; onPress: () => void; onPressIn: () => void; touched: boolean; trip: TripSummary }) {
  const theme = useAppTheme();
  const { height, width } = useWindowDimensions();
  const sizes = windowSizes({ height, large: useLargeText(), width });
  const words = useAnimatedStyle(() => ({ opacity: wordsOpacity(at.get() - index) }));
  const box = useRef<ComponentRef<typeof View>>(null);
  const { tripId } = trip;
  // Read before the first frame is drawn; `onLayout` comes after it, and says every change since.
  useLayoutEffect(() => {
    const tall = box.current?.getBoundingClientRect?.().height;
    if (tall) onHeight(tripId, tall, true);
  }, [onHeight, tripId]);
  return (
    <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" onLayout={({ nativeEvent: { layout } }) => onHeight(tripId, layout.height)} pointerEvents={touched ? 'auto' : 'none'} ref={box} style={words} testID={`words-${tripId}`}>
      {/* The words start above the end of the window's place (`WindowWords`). The button starts there
          with them, so all of their row takes a tap: the boxes that only lay them out are not
          there on the phone. It ends where the next trip's small name begins, if that shows, and
          a long name still spills out to the right. A press ends when the
          finger moves outside the button and this room around it, so the room takes that in, with
          the clear room a title keeps over its capitals on iPhone. */}
      <Pressable accessible={false} focusable={false} onPress={onPress} onPressIn={onPressIn} pressRetentionOffset={{ bottom: 30, left: 20, right: width, top: 40 }} style={{ marginTop: -sizes.words, paddingTop: sizes.words, width: sizes.nextNamed && !last ? sizes.pitch + theme.frame : width }}>
        <TripWords beside={!last} now={now} trip={trip} />
      </Pressable>
    </Animated.View>
  );
}

/**
 * The small name of the next trip at the screen's edge, beside the words of the trip at the front
 * (`previous`). While those take touches (`touched`), it opens its own trip, from the clear room over
 * its capitals too. It lies over them and takes no more than its own words: all beside it stays with the trip behind.
 */
function NextName({ at, index, now, onPress, onPressIn, previous, touched, trip }: { at: SharedValue<number>; index: number; now: number; onPress: () => void; onPressIn: () => void; previous: string; touched: boolean; trip: TripSummary }) {
  const next = useAnimatedStyle(() => ({ opacity: nextNameOpacity(at.get() - index) }));
  return (
    <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents={touched ? 'box-none' : 'none'} style={[StyleSheet.absoluteFill, next]}>
      <NextWords now={now} onPress={onPress} onPressIn={onPressIn} previous={previous} trip={trip} />
    </Animated.View>
  );
}

/**
 * One trip on the wall: its window, its words under it when it is at the front, and its name in
 * small while it is the next one. The window is the button, and says all there is
 * to say of the trip; a tap on the words or the small name opens it too.
 */
function TripBay({
  at,
  draws,
  index,
  now,
  onHeight,
  onOpen,
  onPressIn,
  touched,
  trips,
  wall,
}: {
  /** How far the row has moved, in windows. */
  at: SharedValue<number>;
  draws: WindowSize | null;
  index: number;
  now: number;
  /** How tall this trip's words are, once laid out. */
  onHeight: OnHeight;
  onOpen: (open: CardOpen) => void;
  onPressIn: (trip: TripSummary) => void;
  /** The trip whose words show and take touches, with the small name of the one after it; -1 for none. */
  touched: number;
  trips: readonly TripSummary[];
  /** How the shut window after the last trip is drawn. */
  wall: WindowSize | null;
}) {
  const last = index === trips.length - 1;
  const trip = trips[index]!;
  const previous = trips[index - 1];
  const i18n = useI18n();
  const { height, width } = useWindowDimensions();
  const sizes = windowSizes({ height, large: useLargeText(), width });
  const { unit } = sizes;
  const button = sizes.height - sizes.words;
  const { stage } = tripTimingText(i18n, trip, now);
  const up = shadeUp(stage);
  const { frame, onReady, open, pixelWidth, prime } = useCardOpen(trip, { height: viewHeight(trip.cover, up) * unit, width: GLASS.width * unit }, onOpen);
  const pressIn = () => {
    prime();
    onPressIn(trip);
  };
  return (
    // The words of one trip reach over the place of the next, so a place itself never takes a touch.
    <View pointerEvents="box-none" style={{ width: last ? width : sizes.pitch }}>
      {last ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.wall]}>
          <WallWindow size={wall} />
        </View>
      ) : null}
      <FirstViewportRise ordinal={index}>
        {/* The button ends where the words begin: the foot of the window's picture is clear, and the
            words of the trip before reach under it. */}
        <PressableScale
          accessibilityLabel={tripSpoken(i18n, trip, stage)}
          accessibilityRole="button"
          onPress={open}
          onPressIn={pressIn}
          outerStyle={{ height: button, marginBottom: sizes.words, width: sizes.pitch }}
          style={{ height: button }}
          testID={`window-${trip.tripId}`}
        >
          {draws ? (
            <TripWindow
              frame={frame}
              onReady={onReady}
              size={draws}
              style={{ marginLeft: -sizes.outset }}
              unit={unit}
              up={up}
            >
              {trip.cover ? (
                <DestinationCover
                  onSharp={index === 0 ? markLeadCoverSharp : undefined}
                  photo={trip.cover}
                  pixelWidth={pixelWidth}
                  priority={index === 0 ? 'high' : 'low'}
                  scrim="none"
                  style={{ bottom: undefined, height: viewHeight(trip.cover, up) * unit }}
                />
              ) : null}
            </TripWindow>
          ) : (
            <View style={{ height: button }} />
          )}
        </PressableScale>
      </FirstViewportRise>
      <BayWords at={at} index={index} last={last} now={now} onHeight={onHeight} onPress={open} onPressIn={pressIn} touched={index === touched} trip={trip} />
      {previous && sizes.nextNamed ? (
        <NextName at={at} index={index} now={now} onPress={open} onPressIn={pressIn} previous={previous.destination} touched={index === touched + 1} trip={trip} />
      ) : null}
    </View>
  );
}

/** The list's box around a trip. It lets a touch through to the words of the trip before, which reach into it. */
function Place({ children, onFocusCapture, onLayout, style }: { children?: ReactNode } & Pick<ComponentProps<typeof View>, 'onFocusCapture' | 'onLayout' | 'style'>) {
  return (
    <View onFocusCapture={onFocusCapture} onLayout={onLayout} pointerEvents="box-none" style={style}>
      {children}
    </View>
  );
}

/**
 * The trips on one wall, a window each: the one happening now or next at the front, the one after it
 * showing at the screen's edge. It stops window by window. Only the windows near the screen are
 * drawn, and at most two of them from the large pictures (see `firstLarge`). With
 * nothing to come, the latest trip that is over stands here alone. `foot` is told where the row and
 * its words stand, for what lies under it.
 */
export function JourneyRail({ foot, now, onOpen, onPressIn, trips }: { foot?: RowFoot; now: number; onOpen: (open: CardOpen) => void; onPressIn: (trip: TripSummary) => void; trips: readonly TripSummary[] }) {
  const theme = useAppTheme();
  const { height, width } = useWindowDimensions();
  const { pitch } = windowSizes({ height, large: useLargeText(), width });
  const at = useSharedValue(0);
  const first = useSharedValue(0);
  const wordsShown = useSharedValue(0);
  const [large, setLarge] = useState(0);
  const [words, setWords] = useState(0);
  const onScroll = useAnimatedScrollHandler(
    (event) => {
      const next = event.contentOffset.x / pitch;
      journeysMoved((next - at.get()) * pitch, 0);
      at.set(next);
      foot?.at.set(next);
      const from = firstLarge(next);
      if (from !== first.get()) {
        first.set(from);
        scheduleOnRN(setLarge, from);
      }
      const showing = wordsAt(next);
      if (showing === wordsShown.get()) return;
      wordsShown.set(showing);
      scheduleOnRN(setWords, showing);
    },
    [foot, pitch]
  );
  const heights = useRef(new Map<string, number>());
  const tellHeights = useCallback(() => {
    foot?.onHeights(trips.map(({ tripId }) => heights.current.get(tripId) ?? 0));
  }, [foot, trips]);
  // A trip gone or come changes the row even when no words are laid out again.
  useLayoutEffect(tellHeights, [tellHeights]);
  const onHeight = useCallback(
    (tripId: string, height: number, first = false) => {
      if (first && heights.current.has(tripId)) return;
      heights.current.set(tripId, height);
      tellHeights();
    },
    [tellHeights]
  );
  const stops = useMemo(() => trips.map((_, index) => index * pitch), [pitch, trips]);
  // Trips can go while the row is on a later one; the row then ends sooner.
  const front = Math.min(large, trips.length - 1);
  const [furthest, setFurthest] = useState(0);
  if (large > furthest) setFurthest(large);
  const touched = Math.min(words, trips.length - 1);
  return (
    <AnimatedFlatList
      CellRendererComponent={Place}
      data={trips}
      decelerationRate="fast"
      disableIntervalMomentum
      extraData={`${front}:${touched}:${furthest}`}
      horizontal
      keyExtractor={(trip) => trip.tripId}
      onScroll={onScroll}
      // A trip's words reach past its own place, so none is taken off the screen by its place alone.
      removeClippedSubviews={false}
      renderItem={({ index }) => (
        <TripBay
          at={at}
          draws={windowDraws(index, front, furthest)}
          index={index}
          now={now}
          onHeight={onHeight}
          onOpen={onOpen}
          onPressIn={onPressIn}
          touched={touched}
          trips={trips}
          wall={index === trips.length - 1 ? windowDraws(trips.length, front, furthest) : null}
        />
      )}
      scrollEnabled={trips.length > 1}
      scrollEventThrottle={16}
      showsHorizontalScrollIndicator={false}
      snapToOffsets={stops}
      style={{ backgroundColor: theme.color.paper }}
      testID="rail-list"
    />
  );
}

const styles = StyleSheet.create({
  // The wall runs on past the screen's edge.
  wall: { overflow: 'hidden' },
});
