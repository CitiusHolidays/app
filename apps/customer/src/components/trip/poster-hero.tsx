import type { TripSummary } from '@citius/backend/customer';
import { AvatarStack, space, Text, TitlePlane, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { wholeWord } from '@/components/one-line';
import { TimingPill, TripProgress } from '@/components/photo-chrome';
import { RoundBackButton } from '@/components/round-button';
import { TextScrim } from '@/components/text-scrim';
import { tripTimingText } from '@/features/trips/card-text';
import { datesAndNights } from '@/features/trips/labels';
import { useI18n } from '@/i18n/i18n';

import { HeroPhoto } from './hero-photo';
import { HERO_TOP_GAP } from './hero-size';

interface PosterHeroProps {
  /** Who is travelling, by first name, and their group, said on one line beside their faces. */
  chips: string[];
  height: number;
  /** The pixel width of the card's photo this hero grew out of, held while its own size loads. */
  heldPixelWidth?: number;
  now: number;
  /** The traveller and the children with them, by name, for their faces. */
  party: readonly string[];
  scrollY: SharedValue<number>;
  trip: TripSummary;
}

/** The longest destination set at the hero size; a longer name takes the display size. */
const HERO_NAME = 8;

/**
 * The trip's hero, the poster (board pick 09, as Direction A draws it): the photo fills the first
 * screen with the back button in glass at the top; on the darkened foot, just above the sheet's
 * lip, the trip's timing in its bright pill, the destination large in the serif with Citius's
 * orange plane, the group in small, its dates, one segment per day while it is under way,
 * and the traveller's party beside their faces. It needs only what the trip list holds, so it
 * draws at once while the detail loads.
 */
export function PosterHero({ chips, height, heldPixelWidth, now, party, scrollY, trip }: PosterHeroProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const i18n = useI18n();
  const { live, stage, text } = tripTimingText(i18n, trip, now);
  const short = trip.destination.length <= HERO_NAME;
  return (
    <View style={{ backgroundColor: theme.color.navy, height }}>
      <HeroPhoto height={height} heldPixelWidth={heldPixelWidth} photo={trip.cover} scrollY={scrollY} />
      <View style={[styles.body, { paddingBottom: theme.radius.card + space.xl, paddingHorizontal: theme.frame, paddingTop: insets.top + HERO_TOP_GAP }]}>
        <RoundBackButton />
        <View>
          <TextScrim bleed={{ bottom: theme.radius.card + space.xl, side: theme.frame }} />
          <TimingPill live={live} text={text} />
          <View accessible accessibilityRole="header" style={styles.words}>
            <View style={styles.name}>
              <Text {...wholeWord(trip.destination)} style={styles.shrink} tone="onNavy" variant={short ? 'hero' : 'display'}>
                {trip.destination}
              </Text>
              <TitlePlane variant={short ? 'hero' : 'display'} />
            </View>
            <Text style={{ color: theme.color.onPhotoMuted, marginTop: space.sm }} variant="meta">
              {trip.groupName}
            </Text>
            <Text style={{ color: theme.color.onPhotoMuted, marginTop: space.md }}>{datesAndNights(i18n, trip)}</Text>
          </View>
          <View style={{ marginTop: space.md }}>
            <TripProgress timing={stage.timing} />
          </View>
          {chips.length || party.length ? (
            <View style={styles.party}>
              {party.length ? <AvatarStack names={party.slice(0, 4)} onPhoto /> : null}
              {chips.length ? (
                <Text style={[styles.shrink, { color: theme.color.onPhotoMuted }]} variant="label">
                  {chips.join(' · ')}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'space-between' },
  name: { alignItems: 'flex-start', flexDirection: 'row', gap: space.sm },
  party: { alignItems: 'center', flexDirection: 'row', gap: space.md - 2, marginTop: space.md },
  shrink: { flexShrink: 1 },
  words: { paddingTop: space.lg },
});
