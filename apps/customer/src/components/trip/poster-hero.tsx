import type { TripSummary } from '@citius/backend/customer';
import { AvatarStack, space, Text, textScale, TitlePlane, useAppTheme } from '@citius/ui';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import type { ReactNode } from 'react';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { wholeWord } from '@/components/one-line';
import { TimingPill, TripProgress } from '@/components/photo-chrome';
import { ClockShade, HeroShade } from '@/components/text-scrim';
import { tripTimingText } from '@/features/trips/card-text';
import { eased } from '@/components/journeys/flight-geometry';
import { waterColours } from '@/features/trips/cover';
import { datesAndNights, groupUnder } from '@/features/trips/labels';
import { useI18n } from '@/i18n/i18n';

import { HeroPhoto } from './hero-photo';
import { HERO_FACE, HERO_TOP_GAP, heroNameSize } from './hero-size';

interface PosterHeroProps {
  /** Who is travelling, by first name, and their group, said on one line beside their faces. */
  chips: string[];
  height: number;
  /** The pixel width of the card's photo this hero grew out of, held while its own size loads. */
  heldPixelWidth?: number;
  /** Large text: the place, its timing and its days stay; the group and the dates are the sheet's to say. */
  large?: boolean;
  now: number;
  /** The traveller and the children with them, by name, for their faces. */
  party: readonly string[];
  /** The opening through the window, 0 to 1: the words rise into place, one after the other, as it ends. Left out, they stand still. */
  rise?: SharedValue<number>;
  scrollY: SharedValue<number>;
  trip: TripSummary;
  /** Told how far down the header its words start. */
  wordsTop?: SharedValue<number>;
}

function Rising({ at, children, order }: { at: SharedValue<number>; children: ReactNode; order: number }) {
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - eased(at.get(), 0.7 + order * 0.02, 0.88 + order * 0.02)) * 22 }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** One of the header's lines, in its place in the order they rise in. */
function Line({ children, order, rise }: { children: ReactNode; order: number; rise?: SharedValue<number> }) {
  return rise ? (
    <Rising at={rise} order={order}>
      {children}
    </Rising>
  ) : (
    children
  );
}

/** The plane beside a name: about .46 of the type's size wide, and the gap before it. */
const planeRoom = (size: number) => size * 0.46 + space.sm;

/** The group and, once they are known, its dates. */
function GroupAndDates({ trip }: Pick<PosterHeroProps, 'trip'>) {
  const dates = datesAndNights(useI18n(), trip);
  const group = groupUnder(trip.groupName, trip.destination);
  return (
    <>
      {group ? (
        <Text style={styles.group} tone="onNavy" variant="secondary">
          {group}
        </Text>
      ) : null}
      {dates ? (
        <Text style={styles.dates} tone="onNavy">
          {dates}
        </Text>
      ) : null}
    </>
  );
}

/**
 * The trip's hero: the place fills the first screen, or the drawn sky when there is no photo of
 * it, with room at the top for the page's Back. Its foot goes down into deep water, and there,
 * just above the sheet's lip, stand the trip's timing in its bright pill, the place large in the
 * serif (with Citius's orange plane while the trip is under way), the group, its dates, one
 * segment per day, and the traveller's party beside their faces. It needs only what the trip list
 * holds, so it draws at once while the detail loads.
 */
export function PosterHero({ chips, height, heldPixelWidth, large = false, now, party, rise, scrollY, trip, wordsTop }: PosterHeroProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { fontScale, width } = useWindowDimensions();
  const i18n = useI18n();
  const { live, stage, text } = tripTimingText(i18n, trip, now);
  // The smallest size is for a name the others would break, so it grows no more than the largest does.
  const caps = { display: theme.type.display.maxFontSizeMultiplier, hero: theme.type.hero.maxFontSizeMultiplier, title: theme.type.hero.maxFontSizeMultiplier };
  const drawn = (role: keyof typeof caps) => theme.type[role].fontSize * textScale(fontScale, caps[role]);
  const plane = live && !large;
  const size = heroNameSize(trip.destination, width - 2 * theme.frame, { display: drawn('display'), hero: drawn('hero') }, plane ? planeRoom(drawn('hero')) : 0);
  const water = waterColours(theme.color, trip.cover);
  return (
    <View style={{ backgroundColor: theme.color.navy, height }}>
      <HeroPhoto header={{ height, width }} height={height} heldPixelWidth={heldPixelWidth} photo={trip.cover} scrollY={scrollY} />
      {trip.cover ? <ClockShade clock={insets.top} colour={water.lake} /> : null}
      <View style={[styles.body, { paddingBottom: theme.radius.card + space.xl, paddingHorizontal: theme.frame, paddingTop: insets.top + HERO_TOP_GAP }]}>
        {/* Where the page's Back stands, which stays as this goes up (`PinnedBack`). */}
        <View style={{ height: theme.minTarget }} />
        <View onLayout={wordsTop ? ({ nativeEvent }) => wordsTop.set(nativeEvent.layout.y) : undefined}>
          <HeroShade bleed={{ bottom: theme.radius.card + space.xl, side: theme.frame }} sky={!trip.cover} water={water} />
          <Line order={0} rise={rise}>
            <TimingPill live={live} text={text} />
          </Line>
          <Line order={1} rise={rise}>
            <View accessible accessibilityRole="header" style={[styles.words, large ? styles.wordsLarge : null]}>
              <View style={styles.name}>
                <Text {...wholeWord(trip.destination)} maxFontSizeMultiplier={caps[size]} style={styles.shrink} tone="onNavy" variant={size}>
                  {trip.destination}
                </Text>
                {plane && size !== 'title' ? <TitlePlane variant={size} /> : null}
              </View>
              {large ? null : <GroupAndDates trip={trip} />}
            </View>
          </Line>
          <Line order={2} rise={rise}>
            <View style={styles.days}>
              <TripProgress timing={stage.timing} />
            </View>
          </Line>
          <Line order={3} rise={rise}>
            {chips.length || party.length ? (
              <View style={styles.party}>
                {party.length ? <AvatarStack names={party.slice(0, 4)} onPhoto size={HERO_FACE} /> : null}
                {chips.length ? (
                  <Text style={styles.shrink} tone="onNavy" variant="label">
                    {chips.join(' · ')}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </Line>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'space-between' },
  dates: { marginTop: space.sm },
  days: { marginTop: space.md },
  group: { marginTop: space.sm + 2 },
  name: { alignItems: 'flex-start', flexDirection: 'row', gap: space.sm },
  party: { alignItems: 'center', flexDirection: 'row', gap: space.md - 2, marginTop: space.md },
  shrink: { flexShrink: 1 },
  words: { paddingTop: space.sm },
  // The pill has grown, so the name stands further off.
  wordsLarge: { paddingTop: space.lg },
});
