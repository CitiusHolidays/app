import type { TripSummary } from '@citius/backend/customer';
import { Text, textScale, useAppTheme } from '@citius/ui';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ClockShade, HeroShade } from '@/components/text-scrim';
import { HeroPhoto } from '@/components/trip/hero-photo';
import { HERO_TOP_GAP, heroNameSize } from '@/components/trip/hero-size';
import { waterColours } from '@/features/trips/cover';
import { useI18n } from '@/i18n/i18n';

import { PlaceNameSkeleton } from './about-skeleton';
import { placeHeroHeight, SHEET_LIP } from './place-hero-size';

/**
 * The trip's photo, shorter than on the trip page, with the place's name on its foot. Without a
 * `title` (the trip is still loading) a bar holds the name's line; without a `trip` the photo is
 * not known either, and the header is plain navy. `wordsTop` is told how far down its words start.
 */
export function PlaceHero({ scrollY, title, trip, wordsTop }: { scrollY: SharedValue<number>; title: string | null; trip: TripSummary | undefined; wordsTop: SharedValue<number> }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { fontScale, width } = useWindowDimensions();
  const { t } = useI18n();
  const height = placeHeroHeight(insets.top);
  // The smallest size grows no more than the largest does, as on the trip's own header.
  const caps = { display: theme.type.display.maxFontSizeMultiplier, hero: theme.type.hero.maxFontSizeMultiplier, title: theme.type.hero.maxFontSizeMultiplier };
  const drawn = (role: keyof typeof caps) => theme.type[role].fontSize * textScale(fontScale, caps[role]);
  const size = heroNameSize(title ?? '', width - 2 * theme.frame, { display: drawn('display'), hero: drawn('hero') });
  const water = waterColours(theme.color, trip?.cover ?? null);
  const foot = SHEET_LIP + theme.radius.card;
  return (
    <View style={[styles.hero, { backgroundColor: theme.color.panel, height }]}>
      {trip ? <HeroPhoto header={{ height, width }} height={height} photo={trip.cover} scrollY={scrollY} /> : null}
      {trip?.cover ? <ClockShade clock={insets.top} colour={water.lake} /> : null}
      <View style={[styles.body, { paddingBottom: foot, paddingHorizontal: theme.frame, paddingTop: insets.top + HERO_TOP_GAP }]}>
        {/* Where the page's Back stands, which stays as this goes up (`PinnedBack`). */}
        <View style={{ height: theme.minTarget }} />
        <View onLayout={({ nativeEvent }) => wordsTop.set(nativeEvent.layout.y)}>
          {trip ? <HeroShade bleed={{ bottom: foot, side: theme.frame }} sky={!trip.cover} water={water} /> : null}
          <View accessible={title !== null} accessibilityRole="header">
            {title ? (
              <Text maxFontSizeMultiplier={caps[size]} tone="onNavy" variant={size}>
                {title}
              </Text>
            ) : (
              <PlaceNameSkeleton />
            )}
            <Text maxFontSizeMultiplier={ABOUT_MAX_SCALE} tone="onNavy">
              {t('about.place')}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

/** The header keeps its height at large text, so the line under the name stops growing here. */
const ABOUT_MAX_SCALE = 1.6;

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'space-between' },
  hero: { overflow: 'hidden' },
});
