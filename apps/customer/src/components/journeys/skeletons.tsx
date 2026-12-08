import { SkeletonCircle as Circle, SkeletonLine as Line, SkeletonPill as Pill, SkeletonPulse as Pulse, SkeletonSection as SectionLine, space, Text, useAppTheme } from '@citius/ui';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cardSizes } from './sizes';

/**
 * Journeys while the first answer is on its way (board pick 31), drawn as the layout it stands in
 * for: the photo cards' own pill, chevron, title, mono dates and chips, so nothing moves when the
 * trips land. The bars breathe on the night layer while a 3G answer is on its way.
 */

/** One photo card: the pill and round chevron at the top, the foot's lines and chips below. */
export function CardSkeleton({ height, lead, width }: { height: number; lead?: boolean; width: number }) {
  const theme = useAppTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.color.photoBase, borderRadius: theme.radius.hero, height, padding: lead ? space.xl : space.lg + 4, width }]}>
      <View style={styles.top}>
        <Pill dark width={120} />
        <Circle dark size={48} />
      </View>
      <View style={{ gap: space.xs + 2 }}>
        <Line dark variant={lead ? 'poster' : 'title'} width="62%" />
        <Line dark variant="mono" width="52%" />
        <Line dark variant="secondary" width="44%" />
        <View style={styles.chips}>
          <Pill dark width={110} />
          <Pill dark width={84} />
        </View>
      </View>
    </View>
  );
}

/** A: the stack. The lead card, a heading and the next card. */
export function StackSkeleton({ label }: { label: string }) {
  const { height, width } = useWindowDimensions();
  const theme = useAppTheme();
  const sizes = cardSizes(width - theme.frame * 2, height);
  return (
    <Pulse>
      <View accessibilityLabel={label} accessible style={{ gap: space.md }}>
        <SectionLine width="35%" />
        <CardSkeleton height={sizes.lead} lead width={width - theme.frame * 2} />
        <View style={{ paddingTop: space.lg }}>
          <SectionLine width="30%" />
        </View>
        <CardSkeleton height={sizes.card} width={width - theme.frame * 2} />
      </View>
    </Pulse>
  );
}

/** B: the rails. A heading over a rail whose second card peeks in from the edge. */
export function RailsSkeleton({ label }: { label: string }) {
  const { height, width } = useWindowDimensions();
  const theme = useAppTheme();
  const sizes = cardSizes(width - theme.frame * 2, height);
  return (
    <Pulse>
      <View accessibilityLabel={label} accessible style={{ gap: space.md }}>
        <SectionLine width="35%" />
        <View style={[styles.rail, { gap: space.md, marginRight: -theme.frame }]}>
          <CardSkeleton height={sizes.lead} lead width={sizes.peek} />
          <CardSkeleton height={sizes.lead} width={sizes.peek} />
        </View>
      </View>
    </Pulse>
  );
}

/**
 * C: the cover, as the lead trip will draw it: the screen's date and title at the top (real text,
 * so the header never leaves while trips load), the timing, name, dates and chips on the foot,
 * and the paper lip. A photo-shaped block in the theme's skeleton colours on paper (the night
 * layer only in dark mode, where the photo's ground is already dark).
 */
export function CoverSkeleton({ height, kicker, label, title }: { height: number; kicker: string; label: string; title: string }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const dark = theme.scheme === 'dark';
  return (
    <View>
      <View
        style={[
          styles.cover,
          {
            backgroundColor: dark ? theme.color.photoBase : theme.color.track,
            height,
            paddingBottom: space.xxl,
            paddingHorizontal: theme.frame,
            paddingTop: insets.top + space.md,
          },
        ]}
      >
        <View accessibilityRole="header" accessible style={{ gap: space.xs + 2 }}>
          <Text numberOfLines={1} style={{ color: dark ? theme.color.onPhotoMuted : theme.color.muted }} variant="mono">
            {kicker}
          </Text>
          <Text tone={dark ? 'onDark' : undefined} variant="display">
            {title}
          </Text>
        </View>
        <Pulse>
          <View accessibilityLabel={label} accessible style={{ gap: space.xs + 2 }}>
            <Pill dark={dark} width={130} />
            <Line dark={dark} variant="poster" width="60%" />
            <Line dark={dark} variant="mono" width="50%" />
            <Line dark={dark} variant="secondary" width="40%" />
            <View style={styles.chips}>
              <Pill dark={dark} width={110} />
              <Pill dark={dark} width={84} />
            </View>
          </View>
        </Pulse>
      </View>
      <View style={{ backgroundColor: theme.color.ground, borderTopLeftRadius: theme.radius.hero, borderTopRightRadius: theme.radius.hero, height: theme.radius.hero, marginTop: -theme.radius.hero }} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { justifyContent: 'space-between', overflow: 'hidden' },
  chips: { flexDirection: 'row', gap: space.sm, paddingTop: space.xs },
  cover: { justifyContent: 'space-between' },
  rail: { flexDirection: 'row', overflow: 'hidden' },
  top: { alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between' },
});
