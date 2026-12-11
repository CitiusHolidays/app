import type { TripSummary } from '@citius/backend/customer';
import { space, Text, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { verticalGradient } from '@/components/gradient';
import { GlassChip, TimingPill, TripProgress } from '@/components/photo-chrome';
import { RoundBackButton } from '@/components/round-button';
import { tripTimingText } from '@/features/trips/card-text';
import { datesAndNights } from '@/features/trips/labels';
import { useI18n } from '@/i18n/i18n';

import { HeroPhoto } from './hero-photo';
import { HERO_TOP_GAP } from './hero-size';

interface PosterHeroProps {
  /** The traveller's own facts: their name, children and group code. */
  chips: string[];
  height: number;
  /** The pixel width of the card's photo this hero grew out of, held while its own size loads. */
  heldPixelWidth?: number;
  now: number;
  scrollY: SharedValue<number>;
  trip: TripSummary;
}

/** How far below the title block its scrim fades out. */
const TITLE_FADE = 48;

/**
 * The darkening behind the poster's title block, sized to it: from the top of the photo down to
 * the last chip at the title scrim's strength (white type reads at 4.5:1 even over snow; see the
 * tokens' contrast tests), then fading out just below. It rides with the words, not the photo.
 */
function TitleScrim() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.titleScrim, { backgroundColor: theme.color.scrimTitle, left: -theme.frame, right: -theme.frame, top: -(insets.top + HERO_TOP_GAP) }]}
    >
      <View style={[styles.titleFade, verticalGradient([theme.color.scrimTitle, theme.color.scrimClear])]} />
    </View>
  );
}

function Chips({ chips }: { chips: string[] }) {
  if (!chips.length) return null;
  return (
    <View style={styles.chips}>
      {chips.map((chip) => (
        <GlassChip key={chip} label={chip} />
      ))}
    </View>
  );
}

/**
 * The trip's hero, the poster (board pick 09): the photo fills the first screen, the destination in
 * the large serif at the top under the group's name in mono, its dates and the traveller's chips
 * below, and the trip's timing with its progress at the foot, just above the sheet's lip. The
 * title block sits on its own scrim, so its dates and chips read on a bright photo. It needs only
 * what the trip list holds, so it draws at once while the detail loads.
 */
export function PosterHero({ chips, height, heldPixelWidth, now, scrollY, trip }: PosterHeroProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const i18n = useI18n();
  const { live, stage, text } = tripTimingText(i18n, trip, now);
  return (
    <View style={{ backgroundColor: theme.color.photoBase, height }}>
      <HeroPhoto height={height} heldPixelWidth={heldPixelWidth} photo={trip.cover} scrollY={scrollY} />
      <View style={[styles.body, { paddingBottom: theme.radius.hero + space.lg, paddingHorizontal: theme.frame, paddingTop: insets.top + HERO_TOP_GAP }]}>
        <View style={{ gap: space.md }}>
          <TitleScrim />
          <RoundBackButton />
          <View accessible accessibilityRole="header" style={{ gap: space.xs + 2, paddingTop: space.sm }}>
            <Text numberOfLines={1} style={{ color: theme.color.onPhotoMuted }} variant="mono">
              {trip.groupName}
            </Text>
            <Text tone="onDark" variant="poster">
              {trip.destination}
            </Text>
            <Text style={{ color: theme.color.onPhotoMuted }}>{datesAndNights(i18n, trip)}</Text>
          </View>
          <Chips chips={chips} />
        </View>
        <View style={{ gap: space.sm }}>
          <TimingPill live={live} text={text} />
          <TripProgress timing={stage.timing} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'space-between' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  titleFade: { height: TITLE_FADE, left: 0, position: 'absolute', right: 0, top: '100%' },
  titleScrim: { bottom: 0, position: 'absolute' },
});
