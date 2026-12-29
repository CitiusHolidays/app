import { QuietState, SkeletonReveal, space, useAppTheme } from '@citius/ui';
import { Stack, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useMemo, useRef, useState } from 'react';
import { type ScrollView, View } from 'react-native';
import Animated, { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { copyFrom } from '@/components/copy-from';
import { Freshness } from '@/components/freshness';
import { StatusBarBackdrop } from '@/components/journeys/top-backdrop';
import { statusBarStyleOver, statusVeilRange, veilIn } from '@/components/status-veil';
import { CompactBar, PinnedBack } from '@/components/trip/compact-bar';
import { HERO_TOP_GAP } from '@/components/trip/hero-size';
import { NotSaved, TripUnavailable } from '@/components/trip-states';
import { AboutSheet } from '@/features/destination/about-sheet';
import { AboutSkeleton } from '@/features/destination/about-skeleton';
import { infoToShow, sectionKeys, shownSections } from '@/features/destination/info';
import { PlaceHero } from '@/features/destination/place-hero';
import { placeHeroHeight, SHEET_LIP } from '@/features/destination/place-hero-size';
import { useSectionJump } from '@/features/destination/use-section-jump';
import { useI18n } from '@/i18n/i18n';
import { useTripData } from '@/specimens/use-seeded-data';

export { ScreenError as ErrorBoundary } from '@/components/error-boundary';

const SHEET_TOP = space.xl + 2;

/**
 * What Citius says about the place: how to get around, money, food, useful words, whom to call. It
 * comes with the trip saved on the phone, so it reads the same offline. The words are Citius's own,
 * shown as written (they are not translated).
 */
export default function AboutPlaceScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { offline, summary, trip } = useTripData(id);
  const detail = trip.data;
  const info = infoToShow(detail?.destinationInfo);
  const sections = useMemo(() => (info ? shownSections(info) : []), [info]);
  // A live answer with the same sections keeps the same keys, so nothing that follows them moves.
  const joined = JSON.stringify(sectionKeys(sections));
  const keys = useMemo(() => JSON.parse(joined) as string[], [joined]);
  const loading = !detail && trip.status !== 'unavailable';

  const hero = placeHeroHeight(insets.top);
  // The bar's own height (`CompactBar`): its padding and a hairline around the back button.
  const bar = insets.top + space.xs + theme.minTarget + space.sm;
  const sheetTop = hero - SHEET_LIP - bar;
  const [chips, setChips] = useState(0);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const reader = useSectionJump(scroll, { bars: bar + chips, keys, sheetTop });
  const barAt = useSharedValue(sheetTop);
  const wordsTop = useSharedValue(0);

  if (detail === null) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <TripUnavailable />
      </>
    );
  }
  const title = info?.title.trim() || summary?.destination || null;
  return (
    <View style={{ backgroundColor: theme.color.paper, flex: 1 }}>
      <Stack.Screen options={{ headerShown: false, statusBarStyle: statusBarStyleOver(reader.onSheet ? 'paper' : 'photo', theme.scheme) }} />
      <PinnedBack bar={title !== null} scrollY={reader.scrollY} sheetTop={barAt} wordsTop={wordsTop} />
      <Animated.ScrollView bounces={false} contentInsetAdjustmentBehavior="never" onContentSizeChange={reader.onContentSizeChange} onLayout={reader.onLayout} onScroll={reader.onScroll} ref={scroll} scrollEventThrottle={16} testID="about-page">
        <PlaceHero scrollY={reader.scrollY} title={loading ? null : title} trip={summary} wordsTop={wordsTop} />
        <View
          style={{
            backgroundColor: theme.color.paper,
            borderTopLeftRadius: theme.radius.card,
            borderTopRightRadius: theme.radius.card,
            marginTop: -SHEET_LIP,
            paddingBottom: insets.bottom + space.xxl,
            paddingHorizontal: theme.frame,
            paddingTop: SHEET_TOP,
          }}
        >
          <SkeletonReveal loading={loading} skeleton={<AboutSkeleton label={t('common.loading')} />}>
            {info ? (
              <AboutSheet bar={bar} destination={summary?.destination ?? ''} info={info} keys={keys} onChipsHeight={setChips} reader={reader} sections={sections} sheetAt={hero - SHEET_LIP + SHEET_TOP} />
            ) : detail ? (
              <QuietState text={t('about.none')} />
            ) : (
              <NotSaved />
            )}
          </SkeletonReveal>
          <Freshness edge="top" gap={space.md} offline={offline} savedAt={copyFrom(trip, offline)} />
        </View>
      </Animated.ScrollView>
      <StatusBarBackdrop colour={theme.color.navy} scrollY={reader.scrollY} stops={veilIn(statusVeilRange(HERO_TOP_GAP))} />
      {title ? <CompactBar onSheet={reader.onSheet} scrollY={reader.scrollY} sheetTop={barAt} title={title} /> : null}
    </View>
  );
}
