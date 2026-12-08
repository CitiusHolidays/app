import type { TripDetail, TripSummary } from '@citius/backend/customer';
import { useToday } from '@citius/core/clock';
import { space, useAppTheme } from '@citius/ui';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Platform, RefreshControl, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { releaseFlight, type Rect, useFlight } from '@/components/journeys/flight';
import { StatusBarBackdrop } from '@/components/journeys/top-backdrop';
import { revealsOnLanding } from '@/components/journeys/grown-trip';
import { RoundBackButton } from '@/components/round-button';
import { TripHeroSkeleton, TripSheetSkeleton } from '@/components/skeletons';
import { ActionTray, StickyBar } from '@/components/trip/actions';
import { CompactBar } from '@/components/trip/compact-bar';
import { DragBack } from '@/components/trip/drag-back';
import { FootHero, PosterHero } from '@/components/trip/heroes';
import { ACTIONS_CLEARANCE, HERO_TOP_GAP, heroHeight, statusVeilRange } from '@/components/trip/hero-size';
import { TripSheet } from '@/components/trip/sheet';
import { useFlyHomeOnClose, useTripScroll } from '@/components/trip/use-trip-scroll';
import { NotSaved, TripUnavailable } from '@/components/trip-states';
import { tripStage } from '@/features/trips/model';
import { useI18n } from '@/i18n/i18n';
import { usePullRefresh } from '@/lib/use-pull-refresh';
import { useTripData } from '@/specimens/use-seeded-data';
import { useVariants } from '@/specimens/use-specimen';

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

const HEROES = { A: PosterHero, B: FootHero };

/** The sheet once the detail is here; nothing saved offline; or its placeholders on the way. */
function SheetBody({
  detail,
  offline,
  plan,
  summary,
  today,
  trip,
  tripId,
}: {
  detail: TripDetail | undefined;
  offline: boolean;
  plan: 'A' | 'B';
  summary: TripSummary | undefined;
  today: number;
  trip: ReturnType<typeof useTripData>['trip'];
  tripId: string;
}) {
  const { t } = useI18n();
  if (detail) return <TripSheet detail={detail} now={today} offline={offline} plan={plan} savedAt={trip.status === 'live' ? null : trip.savedAt} tripId={tripId} />;
  if (trip.status === 'unavailable') return <NotSaved />;
  return <TripSheetSkeleton label={t('common.loading')} ongoing={summary ? tripStage(summary, today).phase === 'ongoing' : false} />;
}

/**
 * One trip. The destination fills the top (hero A the poster, B the photo with its words on the
 * foot); the sheet slides over it with what is up next, the trip's facts, the day plan, who to call
 * and the latest updates; the actions float over the page (A the tray, B the sticky bar). It opens
 * in stages on a slow link: the hero from the trip list at once, the sheet's placeholders until the
 * detail arrives, then the detail in their place. Nothing above the sheet moves when it lands.
 *
 * Grown from its Journeys card (variant "open" A), the page can be dragged back down into the
 * card from the top of the page, and every way back hands the photo's rect to Journeys so the card
 * flies home from where the photo was. Pushed (B), it is the platform's push with pull-to-refresh.
 */
export default function TripScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const i18n = useI18n();
  const variants = useVariants();
  const { id } = useLocalSearchParams<{ id: string }>();
  const tripId = id ?? '';
  const { offline, summary, trip } = useTripData(id);
  const refresh = usePullRefresh(trip.status === 'live');
  // The trip's stage, timing and today's stop follow the calendar day alone (the `now` the parts
  // below take is today's local midnight), so the screen re-renders at midnight, not every minute.
  const today = useToday();
  const detail = trip.data;
  const grows = variants.open === 'A';
  const flight = useFlight();
  const heldPixelWidth = grows && flight?.tripId === tripId ? flight.cardPixelWidth : undefined;
  const hero = heroHeight(variants.hero, screenHeight, insets.top);
  const veil = statusVeilRange(HERO_TOP_GAP);

  const { onScroll, onSheet, scrollY, sheetTop } = useTripScroll();
  useFlyHomeOnClose(grows, hero, scrollY, tripId);

  const letGo = (rect: Rect, velocityY: number) => {
    releaseFlight(tripId, rect, velocityY);
    router.back();
  };

  if (detail === null) return <TripUnavailable />;
  const Hero = HEROES[variants.hero];
  return (
    <DragBack
      enabled={grows}
      flying={heldPixelWidth !== undefined}
      heroHeight={hero}
      onRelease={letGo}
      revealOnLanding={heldPixelWidth !== undefined && flight?.phase === 'open' && revealsOnLanding(Platform.OS)}
      scrollY={scrollY}
    >
      <View style={{ backgroundColor: theme.color.ground, flex: 1 }}>
        <Animated.ScrollView
          bounces={!grows}
          contentInsetAdjustmentBehavior="never"
          onScroll={onScroll}
          refreshControl={grows ? undefined : <RefreshControl onRefresh={refresh.onRefresh} refreshing={refresh.refreshing} tintColor={theme.color.onDark} />}
          scrollEventThrottle={16}
          style={{ backgroundColor: theme.color.ground }}
        >
          <Stack.Screen options={{ statusBarStyle: onSheet && theme.scheme !== 'dark' ? 'dark' : 'light' }} />
          <View
            onLayout={(event) => {
              sheetTop.set(event.nativeEvent.layout.height - theme.radius.hero - space.sm - insets.top);
            }}
          >
            {summary ? (
              <Hero
                chips={yourChips(i18n, summary, detail)}
                height={hero}
                heldPixelWidth={heldPixelWidth}
                now={today}
                scrollY={scrollY}
                stagger={variants.stagger === 'B'}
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
            <SheetBody detail={detail} offline={offline} plan={variants.plan} summary={summary} today={today} trip={trip} tripId={tripId} />
          </View>
          {/* Room for the last block to clear the actions and the home indicator. */}
          <View style={{ height: insets.bottom + ACTIONS_CLEARANCE }} />
        </Animated.ScrollView>
        {/* The photo's own night under the clock as the hero scrolls up, so its words never sit under it. */}
        <StatusBarBackdrop colour={theme.color.photoBase} from={veil[0]} scrollY={scrollY} to={veil[1]} />
        {summary ? <CompactBar onSheet={onSheet} scrollY={scrollY} sheetTop={sheetTop} title={summary.destination} /> : null}
        {variants.actions === 'A' ? <ActionTray detail={detail} revealAt={hero * 0.5} scrollY={scrollY} tripId={tripId} /> : <StickyBar detail={detail} />}
      </View>
    </DragBack>
  );
}
