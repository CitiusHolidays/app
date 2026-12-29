import type { TripDetail, TripSummary } from '@citius/backend/customer';
import { useToday } from '@citius/core/clock';
import { SkeletonReveal, space, Tag, Text, useAppTheme, useLargeText } from '@citius/ui';
import { useEffect, useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useUnderClock } from '@/components/clock-over';
import { copyFrom } from '@/components/copy-from';
import { flightMotion, useFlownPixelWidth } from '@/components/journeys/flight';
import { eased } from '@/components/journeys/flight-geometry';
import { grownTripOptions, setColdTrip } from '@/components/journeys/grown-trip';
import { StatusBarBackdrop } from '@/components/journeys/top-backdrop';
import { closeScreen } from '@/lib/navigation';
import { TripHeroSkeleton, TripSheetSkeleton } from '@/components/skeletons';
import { statusBarStyleOver, statusVeilRange, veilIn } from '@/components/status-veil';
import { ActionTray } from '@/components/trip/actions';
import { CompactBar, PinnedBack } from '@/components/trip/compact-bar';
import { DragBack, DragBackScroll } from '@/components/trip/drag-back';
import { ACTIONS_CLEARANCE, HERO_TOP_GAP, heroHeight } from '@/components/trip/hero-size';
import { LineInSight, useEndInSight } from '@/components/trip/line-in-sight';
import { PosterHero } from '@/components/trip/poster-hero';
import { TripSheet } from '@/components/trip/sheet';
import { useGlidingScroll, useTripScroll, useWayBack } from '@/components/trip/use-trip-scroll';
import { NotSaved, TripUnavailable } from '@/components/trip-states';
import { datesAndNights, groupUnder, ownGroup } from '@/features/trips/labels';
import { waterColours } from '@/features/trips/cover';
import { tripStage } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';
import { useTripData } from '@/specimens/use-seeded-data';

export { ScreenError as ErrorBoundary } from '@/components/error-boundary';

/** The traveller's own line under the title: their name, group code and children, as chips. */
function yourChips(i18n: ReturnType<typeof useI18n>, trip: TripSummary, detail: TripDetail | undefined) {
  const name = detail ? detail.me?.fullName : trip.travellerName;
  const minors = detail ? detail.minors.length : trip.minorCount;
  const group = ownGroup(trip, detail);
  // An older saved list has no group code, so it goes last: arriving, it joins the row without moving the chips there.
  return [
    name ? i18n.t('trip.you', { name }) : null,
    minors ? i18n.tn('journeys.withChildren', minors) : null,
    group ? i18n.t('trip.group', { code: group }) : null,
  ].filter((item): item is string => Boolean(item));
}

/**
 * The poster's line beside the party's faces: who is travelling by first name, as one phrase
 * ("Asha, Kiran and Tara"), then the group. Until the detail arrives with the children's names,
 * the children are counted.
 */
function posterLine(i18n: ReturnType<typeof useI18n>, trip: TripSummary, detail: TripDetail | undefined) {
  const group = ownGroup(trip, detail);
  const first = partyNames(trip, detail).map((name) => name.trim().split(/\s+/)[0] ?? name);
  const [one, two] = first;
  const last = first.at(-1) ?? null;
  const party =
    first.length > 2
      ? i18n.t('trip.partyMany', { last: last ?? '', names: first.slice(0, -1).join(', ') })
      : one && two
        ? i18n.t('trip.partyTwo', { first: one, second: two })
        : last;
  return [
    party,
    !detail && trip.minorCount ? i18n.tn('journeys.withChildren', trip.minorCount) : null,
    group ? i18n.t('trip.group', { code: group }) : null,
  ].filter((item): item is string => Boolean(item));
}

/** The traveller and the children with them, by name, for their faces on the poster. */
function partyNames(trip: TripSummary, detail: TripDetail | undefined) {
  const name = detail ? detail.me?.fullName : trip.travellerName;
  return [name, ...(detail?.minors.map((minor) => minor.fullName) ?? [])].filter((item): item is string => Boolean(item));
}

/** The group, the dates and the traveller's chips at the top of the sheet, on paper, when the text is too large for the poster. */
function SheetFacts({ chips, trip }: { chips: string[]; trip: TripSummary }) {
  const dates = datesAndNights(useI18n(), trip);
  const group = groupUnder(trip.groupName, trip.destination);
  return (
    <View style={styles.sheetFacts}>
      {group ? <Text variant="secondary">{group}</Text> : null}
      {dates ? <Text>{dates}</Text> : null}
      {chips.length ? (
        <View style={styles.sheetChips}>
          {chips.map((chip) => (
            <Tag key={chip} label={chip} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** The sheet rises this far as the trip is opened through its window, from here in the move. */
const SHEET_RISE = 150;
const SHEET_FROM = 0.56;

/** Space between the tray and the last block above it. */
const OVER_TRAY = space.xl;
/** The room the tray takes under that block, besides its own height (it sits `space.md` over the inset). */
const TRAY_ROOM = space.md + OVER_TRAY;

/** The sheet once the detail is here; nothing saved offline; or its placeholders on the way. */
function SheetBody({
  detail,
  offline,
  summary,
  today,
  trip,
  tripId,
}: {
  detail: TripDetail | undefined;
  offline: boolean;
  summary: TripSummary | undefined;
  today: number;
  trip: ReturnType<typeof useTripData>['trip'];
  tripId: string;
}) {
  const { t } = useI18n();
  // The sheet crossfades in over its placeholders when the detail lands after the trip opened (F1).
  return (
    <SkeletonReveal
      loading={!detail && trip.status !== 'unavailable'}
      skeleton={<TripSheetSkeleton label={t('common.loading')} ongoing={summary ? tripStage(summary, today).phase === 'ongoing' : false} />}
      style={SHEET_GAP}
    >
      {detail ? <TripSheet detail={detail} live={trip.status === 'live'} now={today} offline={offline} savedAt={copyFrom(trip, offline)} tripId={tripId} /> : <NotSaved />}
    </SkeletonReveal>
  );
}

const { progress } = flightMotion;

/** Where in the opening the clock stops standing on the wall and stands on the photo. */
const CLOCK_ON_PHOTO = 0.5;

/**
 * The clock and icons follow the surface under them: light over the photo and its night band, the
 * scheme's once the paper bar is in, and the scheme's over Journeys' wall while a trip opened
 * through its window is still, or again, short of the photo. By itself, so the page is not drawn
 * again half way.
 */
function TripChrome({ flown, onSheet }: { flown: boolean; onSheet: boolean }) {
  const { scheme } = useAppTheme();
  const [onPhoto, setOnPhoto] = useState(false);
  useAnimatedReaction(
    () => progress.get() >= CLOCK_ON_PHOTO,
    (now, before) => {
      if (now !== before) scheduleOnRN(setOnPhoto, now);
    }
  );
  const surface = onSheet || (flown && !onPhoto) ? 'paper' : 'photo';
  useUnderClock(surface);
  const { animation, animationDuration } = grownTripOptions(Platform.OS, flown);
  return <Stack.Screen options={{ animation, animationDuration, statusBarStyle: statusBarStyleOver(surface, scheme) }} />;
}

/** The way back (`useWayBack`), by itself so the page is not drawn again as the opening goes through its phases. */
function WayBack({ tripId }: { tripId: string }) {
  useWayBack(tripId);
  return null;
}

/** The sheet's blocks keep the sheet's own spacing inside the reveal. */
const SHEET_GAP = { gap: space.lg + 4 } as const;

/**
 * One trip. The destination fills the top as a poster; the sheet slides over it with what is up
 * next, the trip's facts, the day plan, who to call and the latest updates; the actions float over
 * the page in a tray. It opens in stages on a slow link: the hero from the trip list at once, the
 * sheet's placeholders until the detail arrives, then the detail in their place. Nothing above the
 * sheet moves when it lands.
 *
 * Opened through its Journeys window, its words rise and its sheet comes up as the layer over the
 * app hands over to it (`flight.ts`), and every way back goes through the window again.
 */
export default function TripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      {/* Beside the page, not in it: it still holds when the trip is taken away and the page says so. */}
      <WayBack tripId={id ?? ''} />
      <TripPage />
    </>
  );
}

function TripPage() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const i18n = useI18n();
  const { id } = useLocalSearchParams<{ id: string }>();
  const tripId = id ?? '';
  const { offline, summary, trip } = useTripData(id);
  // The trip's stage, timing and today's stop follow the calendar day alone (the `now` the parts
  // below take is today's local midnight), so the screen re-renders at midnight, not every minute.
  const today = useToday();
  const detail = trip.data;
  const heldPixelWidth = useFlownPixelWidth(tripId);
  const flown = heldPixelWidth !== undefined;
  const hero = heroHeight(screenHeight);
  const veil = veilIn(statusVeilRange(HERO_TOP_GAP));

  const { onScroll, onSheet, scrollY, sheetTop } = useTripScroll();
  // Large text: the group, the dates and the traveller's chips move from the poster into the sheet and their faces leave it
  // (the poster keeps its height for the grow and the drag-back, and has no room for them under
  // the sheet's lip).
  const large = useLargeText();
  const [trayHeight, setTrayHeight] = useState(0);
  const { glide, seen } = useGlidingScroll(flown, scrollY);
  const wordsTop = useSharedValue(0);
  const { blocksRef, changed, onTopBar, props: endInSight } = useEndInSight(scrollY, OVER_TRAY);
  const rise = useAnimatedStyle(() => ({ transform: [{ translateY: flown ? (1 - eased(progress.get(), SHEET_FROM, 1)) * SHEET_RISE : 0 }] }));
  // A trip opened cold from a link has nothing under it to go back to: Journeys, then.
  useEffect(() => setColdTrip(!router.canGoBack()), []);

  if (detail === null) return <TripUnavailable />;
  return (
    <DragBack
      flown={flown}
      onRelease={closeScreen}
      scrollY={scrollY}
    >
      {/* The edge swipe is off here (drag-back is the way out), so VoiceOver's escape scrub leaves too. */}
      <View onAccessibilityEscape={() => closeScreen()} style={{ backgroundColor: theme.color.paper, flex: 1 }}>
        <PinnedBack bar={summary !== undefined} scrollY={seen} sheetTop={sheetTop} wordsTop={wordsTop} />
        {/* On iOS its scrolling waits for the drag-back to decide (B2). */}
        <DragBackScroll>
          <Animated.ScrollView
            {...endInSight}
            bounces={false}
            contentInsetAdjustmentBehavior="never"
            onScroll={onScroll}
            scrollEventThrottle={16}
            style={{ backgroundColor: theme.color.paper }}
          >
            <TripChrome flown={flown} onSheet={onSheet} />
            <Animated.View ref={blocksRef} style={glide}>
              <View
                onLayout={(event) => {
                  sheetTop.set(event.nativeEvent.layout.height - theme.radius.card - space.sm - insets.top);
                }}
              >
                {summary ? (
                  <PosterHero
                    chips={large ? [] : posterLine(i18n, summary, detail)}
                    height={hero}
                    heldPixelWidth={heldPixelWidth}
                    large={large}
                    now={today}
                    party={large ? [] : partyNames(summary, detail)}
                    rise={flown ? progress : undefined}
                    scrollY={seen}
                    trip={summary}
                    wordsTop={wordsTop}
                  />
                ) : (
                  <TripHeroSkeleton back={<View style={{ height: theme.minTarget }} />} height={hero} />
                )}
              </View>
              {/* The header's foot carries on where the sheet has yet to rise. */}
              {flown && summary ? <View pointerEvents="none" style={[styles.foot, { backgroundColor: waterColours(theme.color, summary.cover).foot, height: screenHeight - hero + SHEET_RISE, top: hero }]} /> : null}
              <Animated.View
                style={[
                  {
                    backgroundColor: theme.color.paper,
                    borderTopLeftRadius: theme.radius.card,
                    borderTopRightRadius: theme.radius.card,
                    gap: space.lg + 4,
                    marginTop: -theme.radius.card - space.sm,
                    paddingHorizontal: theme.frame,
                    paddingTop: space.xl,
                  },
                  rise,
                ]}
              >
                {large && summary ? <SheetFacts chips={yourChips(i18n, summary, detail)} trip={summary} /> : null}
                <LineInSight value={changed}>
                  <SheetBody detail={detail} offline={offline} summary={summary} today={today} trip={trip} tripId={tripId} />
                </LineInSight>
              </Animated.View>
              {/* Room for the last block to clear the actions and the home indicator. */}
              <View style={{ height: insets.bottom + Math.max(ACTIONS_CLEARANCE, trayHeight + TRAY_ROOM) }} />
            </Animated.View>
          </Animated.ScrollView>
        </DragBackScroll>
        {/* The photo's own night under the clock as the hero scrolls up, so its words never sit under it. */}
        <StatusBarBackdrop colour={theme.color.navy} scrollY={seen} stops={veil} />
        {summary ? <CompactBar onHeight={onTopBar} onSheet={onSheet} scrollY={seen} sheetTop={sheetTop} title={summary.destination} /> : null}
        <ActionTray detail={detail} onHeight={setTrayHeight} revealAt={hero * 0.5} scrollY={seen} tripId={tripId} />
      </View>
    </DragBack>
  );
}

const styles = StyleSheet.create({
  foot: { left: 0, position: 'absolute', right: 0 },
  sheetChips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  sheetFacts: { gap: space.sm + 2 },
});
