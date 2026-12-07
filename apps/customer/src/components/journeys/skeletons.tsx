import { SkeletonCircle as Circle, SkeletonLine as Line, SkeletonPill as Pill, SkeletonPulse as Pulse, SkeletonSection as SectionLine, space, useAppTheme } from '@citius/ui';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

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

/** C: the cover. The lead trip's full-bleed photo with its words at the foot. */
export function CoverSkeleton({ height, label }: { height: number; label: string }) {
  const theme = useAppTheme();
  return (
    <Pulse>
      <View accessibilityLabel={label} accessible style={[styles.cover, { backgroundColor: theme.color.photoBase, height, paddingHorizontal: theme.frame }]}>
        <Pill dark width={130} />
        <Line dark variant="poster" width="60%" />
        <Line dark variant="mono" width="50%" />
        <Line dark variant="secondary" width="40%" />
        <View style={styles.chips}>
          <Pill dark width={110} />
          <Pill dark width={84} />
        </View>
      </View>
    </Pulse>
  );
}

const styles = StyleSheet.create({
  card: { justifyContent: 'space-between', overflow: 'hidden' },
  chips: { flexDirection: 'row', gap: space.sm, paddingTop: space.xs },
  cover: { gap: space.xs + 2, justifyContent: 'flex-end', paddingBottom: space.xxl },
  rail: { flexDirection: 'row', overflow: 'hidden' },
  top: { alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between' },
});
