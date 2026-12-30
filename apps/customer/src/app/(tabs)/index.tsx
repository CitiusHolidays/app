import type { TripSummary } from '@citius/backend/customer';
import { usePerfMark } from '@citius/core/perf';
import { useToday } from '@citius/core/clock';
import { useAppTheme, useLargeText, useReducedMotion } from '@citius/ui';
import { ObserveInteractiveMarker } from 'expo-observe';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { copyFrom } from '@/components/copy-from';
import type { CardOpen } from '@/components/journeys/card-open';
import { JourneysCover } from '@/components/journeys/cover';
import { FirstViewportProvider, useFirstViewport } from '@/components/journeys/first-viewport';
import { type Flight, flightMotion, flightStore, journeysBack, journeysHidden, journeysLeft, makeWay, openThrough, primeStore, readyFlight, type Rect, tripsHome } from '@/components/journeys/flight';
import { flightCourse } from '@/components/journeys/flight-course';
import { nearerAbout } from '@/components/journeys/flight-geometry';
import { journeyWall } from '@/components/journeys/rails';
import { shadeUp } from '@/components/journeys/shade';
import { windowSizes } from '@/components/journeys/sizes';
import { HERO_TOP_GAP, heroHeight } from '@/components/trip/hero-size';
import { featuredTrip, journeyRows, tripStage } from '@/features/trips/model';
import { prefetchCover } from '@/features/trips/prefetch-cover';
import { formatLongDate } from '@/i18n/format';
import { useI18n } from '@/i18n/i18n';
import { usePullRefresh } from '@/lib/use-pull-refresh';
import { useJourneysData } from '@/specimens/use-seeded-data';
import { useStaggerExperiment } from '@/specimens/use-specimen';

/** After a tap opens a trip, how long another one is left alone: two fingers, or a double tap, open one trip. */
const ONE_TAP_MS = 600;

/** How far around the trip's back button a tap still counts as on it (`RoundBackButton`). */
const BACK_SLOP = 8;

const { course, drift, flying, progress, wall } = flightMotion;

function openTrip(tripId: string) {
  router.push({ params: { id: tripId }, pathname: '/trip/[id]' });
}

/**
 * Journeys: the trip happening now or next as a plane window onto the place, the trips after it
 * beside it, past trips as rows, and the way in with an invite (see `JourneysCover`). A window
 * opened is gone through into its trip (`flight.ts`); a past trip, and any trip under reduced
 * motion, fades in.
 */
export default function Journeys() {
  const theme = useAppTheme();
  const i18n = useI18n();
  const reduced = useReducedMotion();
  const { offline, pendingInvite, trips } = useJourneysData();
  // Every trip's phase, timing and the date above the title follow the calendar day alone, so the
  // rows are rebuilt at midnight rather than every minute.
  const today = useToday();
  const { height, width } = useWindowDimensions();
  const list = useMemo(() => trips.data ?? [], [trips.data]);
  const rows = useMemo(() => journeyRows(list, today), [list, today]);
  const refresh = usePullRefresh(trips.status === 'live');
  const shown = trips.status === 'live' || trips.status === 'saved';
  usePerfMark('customer', 'trips-visible', shown && list.length > 0);
  // CH7's experiment (dev flag): the first cards this Journeys shows rise in, once.
  const firstViewport = useFirstViewport(useStaggerExperiment(), list.length > 0);

  // The trip most likely to be opened next: start its header photo now.
  const leadCover = featuredTrip(list, today)?.cover ?? null;
  useEffect(() => {
    prefetchCover(leadCover, { height, width }, 'disk');
  }, [height, leadCover, width]);

  const front = useMemo(() => journeyWall(rows).front, [rows]);
  const insets = useSafeAreaInsets();
  const large = useLargeText();
  const savedAt = copyFrom(trips, offline);
  /** All the layer needs to go through this trip's window, the middle of whose glass is at `middle` (not known until it is tapped). */
  const flightOf = (trip: TripSummary, pixelWidth: number, middle?: { x: number; y: number }): Omit<Flight, 'phase'> => {
    const up = shadeUp(tripStage(trip, today));
    const screen = { height, width };
    // No default in the parameters: the React Compiler leaves the whole screen alone for one.
    const centre = middle ?? { x: width / 2, y: height / 2 };
    const reach = theme.minTarget + 2 * BACK_SLOP;
    return {
      back: { height: reach, width: reach, x: theme.frame - BACK_SLOP, y: insets.top + HERO_TOP_GAP - BACK_SLOP },
      cardPixelWidth: pixelWidth,
      course: flightCourse({ centre, hero: heroHeight(height), photo: trip.cover, screen, unit: windowSizes({ height, large, width }).unit, up }),
      trip,
      tripId: trip.tripId,
      up,
    };
  };

  const onPressIn = (trip: TripSummary) => {
    const prime = primeStore.get();
    const through = !reduced && prime?.tripId === trip.tripId && front.some((item) => item.tripId === trip.tripId);
    // Android decodes what is fetched ahead whole, under a key by its size that no view on the page
    // ever asks for: for a wide photo 15 MB for nothing, just as the move's own pictures come. The
    // page has the window's photo until its own is there.
    if (!through || Platform.OS !== 'android') prefetchCover(trip.cover, { height, width }, 'memory');
    if (through) readyFlight(flightOf(trip, prime.cardPixelWidth));
  };
  /** Where a window's middle stands. While another comes home Journeys still moves with it, so it is counted from there along the row, and by how far a finger has moved that since. */
  const middleOf = (trip: TripSummary, { height: tall, width: wide, x, y }: Rect) => {
    const coming = flightStore.get();
    const place = (tripId: string) => front.findIndex((item) => item.tripId === tripId);
    if (coming?.phase !== 'landing' || place(coming.tripId) < 0) return { x: x + wide / 2, y: y + tall / 2 };
    const { centre } = coming.course;
    const moved = drift.get();
    return { x: centre.x + (place(trip.tripId) - place(coming.tripId)) * windowSizes({ height, large, width }).pitch - moved.x, y: centre.y - moved.y };
  };
  const openedAt = useRef({ home: 0, ms: -Infinity });
  const onOpen = ({ at, pixelWidth, rect, trip }: CardOpen) => {
    const inFlight = flightStore.get();
    // Tapped again before it is home: the same trip turns round, any other waits its turn.
    const again = inFlight !== null && inFlight.phase !== 'ready' && inFlight.tripId === trip.tripId && rect !== null;
    const now = Date.now();
    // A trip that has come home since the last tap was opened by it; this one is new.
    if (!again && tripsHome() === openedAt.current.home && Math.abs(now - openedAt.current.ms) < ONE_TAP_MS) return;
    openedAt.current = { home: tripsHome(), ms: now };
    if (!reduced && rect) {
      const from = () => flightOf(trip, pixelWidth, middleOf(trip, rect));
      openThrough(from(), () => openTrip(trip.tripId), at, () => from().course);
      return;
    }
    if (inFlight?.phase === 'landing') makeWay();
    else if (inFlight && inFlight.phase !== 'ready') return;
    openTrip(trip.tripId);
  };
  // In front again, whichever way the trip went.
  useFocusEffect(
    useCallback(() => {
      journeysBack(Platform.OS === 'android' ? 'android' : 'ios');
      return journeysLeft;
    }, [])
  );
  // The wall the window is in: it comes nearer with it, so everything on it stays in its place beside it.
  const size = useSharedValue({ height, width });
  const nearer = useAnimatedStyle(() => {
    const along = course.get();
    const p = progress.get();
    if (!along || p === 0) return { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] };
    const { scale, x, y } = nearerAbout(along, p, { x: size.get().width / 2, y: size.get().height / 2 });
    return { opacity: journeysHidden(flying.get(), p, wall.get()) ? 0 : 1, transform: [{ translateX: x }, { translateY: y }, { scale }] };
  });
  const openInvite = () => {
    if (pendingInvite && pendingInvite !== 'seed') router.push({ params: { token: pendingInvite }, pathname: '/invite' });
    else router.push('/invite-entry');
  };

  const { status } = trips;
  return (
    <View style={[styles.fill, { backgroundColor: theme.color.paper }]}>
      <Animated.View onLayout={({ nativeEvent: { layout } }) => size.set({ height: layout.height, width: layout.width })} style={[styles.fill, nearer]} testID="journeys">
      {shown ? <ObserveInteractiveMarker params={{ saved: status === 'saved', trips: list.length }} /> : null}
      <FirstViewportProvider value={firstViewport}>
        <JourneysCover
          invited={Boolean(pendingInvite)}
          kicker={formatLongDate(i18n.language.intl, today)}
          offline={offline}
          onInvite={openInvite}
          onOpen={onOpen}
          onPressIn={onPressIn}
          refresh={refresh}
          rows={rows}
          savedAt={savedAt}
          state={shown ? 'shown' : status === 'loading' ? 'loading' : 'unavailable'}
          today={today}
        />
      </FirstViewportProvider>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
