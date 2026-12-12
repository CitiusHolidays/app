import type { TripDetail, TripSummary } from '@citius/backend/customer';
import { useToday } from '@citius/core/clock';
import { SkeletonReveal, space, Tag, useAppTheme, useLargeText } from '@citius/ui';
import { useState } from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { releaseFlight, type Rect, useFlight } from '@/components/journeys/flight';
import { StatusBarBackdrop } from '@/components/journeys/top-backdrop';
import { revealsOnLanding } from '@/components/journeys/grown-trip';
import { RoundBackButton } from '@/components/round-button';
import { closeScreen } from '@/lib/navigation';
import { TripHeroSkeleton, TripSheetSkeleton } from '@/components/skeletons';
import { statusBarStyleOver, statusVeilRange, veilIn } from '@/components/status-veil';
import { ActionTray } from '@/components/trip/actions';
import { CompactBar } from '@/components/trip/compact-bar';
import { DragBack, DragBackScroll } from '@/components/trip/drag-back';
import { ACTIONS_CLEARANCE, HERO_TOP_GAP, heroHeight } from '@/components/trip/hero-size';
import { PosterHero } from '@/components/trip/poster-hero';
import { TripSheet } from '@/components/trip/sheet';
import { useFlyHomeOnClose, useTripScroll } from '@/components/trip/use-trip-scroll';
import { NotSaved, TripUnavailable } from '@/components/trip-states';
import { tripStage } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';
import { useTripData } from '@/specimens/use-seeded-data';

export { ScreenError as ErrorBoundary } from '@/components/error-boundary';

/** The traveller's own line under the title: their name, group code and children, as chips. */
function yourChips(i18n: ReturnType<typeof useI18n>, trip: TripSummary, detail: TripDetail | undefined) {
  const name = detail ? detail.me?.fullName : trip.travellerName;
  const minors = detail ? detail.minors.length : trip.minorCount;
  // The group code comes only with the detail, so it goes last: arriving, it joins the row
  // without moving the chips already there.
  return [
    name ? i18n.t('trip.you', { name }) : null,
    minors ? i18n.tn('journeys.withChildren', minors) : null,
    detail?.me?.groupCode ? i18n.t('trip.group', { code: detail.me.groupCode }) : null,
  ].filter((item): item is string => Boolean(item));
}

/**
 * The poster's line beside the party's faces: who is travelling by first name, as one phrase
 * ("Asha, Kiran and Tara"), then the group. Until the detail arrives with the children's names,
 * the children are counted.
 */
function posterLine(i18n: ReturnType<typeof useI18n>, trip: TripSummary, detail: TripDetail | undefined) {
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
    detail?.me?.groupCode ? i18n.t('trip.group', { code: detail.me.groupCode }) : null,
  ].filter((item): item is string => Boolean(item));
}

/** The traveller and the children with them, by name, for their faces on the poster. */
function partyNames(trip: TripSummary, detail: TripDetail | undefined) {
  const name = detail ? detail.me?.fullName : trip.travellerName;
  return [name, ...(detail?.minors.map((minor) => minor.fullName) ?? [])].filter((item): item is string => Boolean(item));
}

/** The traveller's chips at the top of the sheet, on paper, when the text is too large for the poster. */
function SheetChips({ chips }: { chips: string[] }) {
  if (!chips.length) return null;
  return (
    <View style={styles.sheetChips}>
      {chips.map((chip) => (
        <Tag key={chip} label={chip} />
      ))}
    </View>
  );
}

/** Space between the tray and the last block above it (the tray sits `space.md` over the inset). */
const TRAY_ROOM = space.md + space.xl;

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
      {detail ? <TripSheet detail={detail} now={today} offline={offline} savedAt={trip.status === 'live' ? null : trip.savedAt} tripId={tripId} /> : <NotSaved />}
    </SkeletonReveal>
  );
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
 * The page grows from its Journeys card and can be dragged back down into it from the top of the
 * page; every way back hands the photo's rect to Journeys so the card flies home from where the
 * photo was.
 */
export default function TripScreen() {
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
  const flight = useFlight();
  const heldPixelWidth = flight?.tripId === tripId ? flight.cardPixelWidth : undefined;
  const hero = heroHeight(screenHeight);
  const veil = veilIn(statusVeilRange(HERO_TOP_GAP));

  const { onScroll, onSheet, scrollY, sheetTop } = useTripScroll();
  // Large text: the traveller's chips move from the poster into the sheet and their faces leave it
  // (the poster keeps its height for the grow and the drag-back, and has no room for them under
  // the sheet's lip).
  const large = useLargeText();
  const [trayHeight, setTrayHeight] = useState(0);
  useFlyHomeOnClose(hero, scrollY, tripId);

  const letGo = (rect: Rect, velocityY: number) => {
    releaseFlight(tripId, rect, velocityY);
    // A trip opened cold from a link has nothing under it to go back to: Journeys, then.
    closeScreen();
  };

  if (detail === null) return <TripUnavailable />;
  return (
    <DragBack
      flying={heldPixelWidth !== undefined}
      heroHeight={hero}
      onRelease={letGo}
      revealOnLanding={heldPixelWidth !== undefined && flight?.phase === 'open' && revealsOnLanding(Platform.OS)}
      scrollY={scrollY}
    >
      {/* The edge swipe is off here (drag-back is the way out), so VoiceOver's escape scrub leaves too. */}
      <View onAccessibilityEscape={closeScreen} style={{ backgroundColor: theme.color.ground, flex: 1 }}>
        {/* On iOS its scrolling waits for the drag-back to decide (B2). */}
        <DragBackScroll>
          <Animated.ScrollView
            bounces={false}
            contentInsetAdjustmentBehavior="never"
            onScroll={onScroll}
            scrollEventThrottle={16}
            style={{ backgroundColor: theme.color.ground }}
          >
            {/* The icons follow the surface under them: light over the photo and its night band, the
                scheme's once the paper bar is in (Journeys under this screen holds its own still). */}
            <Stack.Screen options={{ statusBarStyle: statusBarStyleOver(onSheet ? 'paper' : 'photo', theme.scheme) }} />
            <View
              onLayout={(event) => {
                sheetTop.set(event.nativeEvent.layout.height - theme.radius.hero - space.sm - insets.top);
              }}
            >
              {summary ? (
                <PosterHero
                  chips={large ? [] : posterLine(i18n, summary, detail)}
                  height={hero}
                  heldPixelWidth={heldPixelWidth}
                  now={today}
                  party={large ? [] : partyNames(summary, detail)}
                  scrollY={scrollY}
                  trip={summary}
                />
              ) : (
                <TripHeroSkeleton back={<RoundBackButton />} height={hero} />
              )}
            </View>
            <View
              style={{
                backgroundColor: theme.color.ground,
                borderTopLeftRadius: theme.radius.hero,
                borderTopRightRadius: theme.radius.hero,
                gap: space.lg + 4,
                marginTop: -theme.radius.hero - space.sm,
                paddingHorizontal: theme.frame,
                paddingTop: space.xl,
              }}
            >
              {large && summary ? <SheetChips chips={yourChips(i18n, summary, detail)} /> : null}
              <SheetBody detail={detail} offline={offline} summary={summary} today={today} trip={trip} tripId={tripId} />
            </View>
            {/* Room for the last block to clear the actions and the home indicator. */}
            <View style={{ height: insets.bottom + Math.max(ACTIONS_CLEARANCE, trayHeight + TRAY_ROOM) }} />
          </Animated.ScrollView>
        </DragBackScroll>
        {/* The photo's own night under the clock as the hero scrolls up, so its words never sit under it. */}
        <StatusBarBackdrop colour={theme.color.photoBase} scrollY={scrollY} stops={veil} />
        {summary ? <CompactBar onSheet={onSheet} scrollY={scrollY} sheetTop={sheetTop} title={summary.destination} /> : null}
        <ActionTray detail={detail} onHeight={setTrayHeight} revealAt={hero * 0.5} scrollY={scrollY} tripId={tripId} />
      </View>
    </DragBack>
  );
}

const styles = StyleSheet.create({
  sheetChips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
