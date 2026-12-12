import { Icon, space, Text, Ticker, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import type { TripTiming } from '@/features/trips/model';

/**
 * The pieces that sit on a destination photo, shared by the Journeys cards and the trip hero:
 * the bright timing pill (its words roll when they change, board pick 36), outlined chips, the
 * round glass chevron, and the day-by-day progress of a trip under way.
 */

/** The trip's timing in a bright pill: a live orange dot while it is under way, a plane before. */
export function TimingPill({ live, text }: { live: boolean; text: string }) {
  const theme = useAppTheme();
  return (
    <View style={[styles.pill, { backgroundColor: theme.color.glassLight, borderRadius: theme.radius.chip }]}>
      {live ? (
        <View style={[styles.dot, { backgroundColor: theme.color.live }]} />
      ) : (
        <Icon color={theme.color.onGlassLight} ios="airplane" md="flight" size={13} />
      )}
      <Ticker style={{ color: theme.color.onGlassLight }} value={text} variant="label" />
    </View>
  );
}

/**
 * A read-only fact on a photo: an outline on the darkened foot (Direction A's group chip). One
 * line on a card of fixed height (its accessible label carries the whole value); `wrap` where the
 * photo grows with its words, so a long name at a large text size keeps its end.
 */
export function GlassChip({ label, wrap = false }: { label: string; wrap?: boolean }) {
  const theme = useAppTheme();
  return (
    <View style={[styles.chip, { borderColor: theme.color.photoOutline, borderRadius: theme.radius.chip }]}>
      <Text numberOfLines={wrap ? undefined : 1} tone="onDark" variant="label">
        {label}
      </Text>
    </View>
  );
}

/** The round chevron on a photo card: says "this opens", the whole card is the button. */
export function RoundChevron({ size = 36 }: { size?: number }) {
  const theme = useAppTheme();
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      style={[styles.round, { backgroundColor: theme.color.glass, borderColor: theme.color.glassEdge, borderRadius: size / 2, height: size, width: size }]}
    >
      <Icon color={theme.color.onGlass} ios="chevron.right" md="chevron_right" size={18} />
    </View>
  );
}

/** The most days drawn one segment each; a longer trip is one continuous line. */
const MAX_SEGMENTS = 21;

/**
 * Days gone of a trip under way, as one lime segment per day on a faint track (Direction A), or a
 * thin line for a long trip.
 */
export function TripProgress({ timing }: { timing: TripTiming }) {
  const theme = useAppTheme();
  if (timing.kind !== 'progress') return null;
  if (timing.total > MAX_SEGMENTS) {
    return (
      <View style={[styles.track, { backgroundColor: theme.color.progressTrackOnPhoto }]}>
        <View style={[styles.fill, { backgroundColor: theme.color.progressOnPhoto, width: `${Math.round((timing.day / timing.total) * 100)}%` }]} />
      </View>
    );
  }
  return (
    <View style={styles.segments} testID="trip-progress-segments">
      {Array.from({ length: timing.total }, (_, offset) => offset + 1).map((day) => (
        <View
          key={day}
          style={[styles.segment, { backgroundColor: day <= timing.day ? theme.color.progressOnPhoto : theme.color.progressTrackOnPhoto }]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { borderWidth: 1, justifyContent: 'center', maxWidth: '100%', minHeight: 28, paddingHorizontal: 12, paddingVertical: 3 },
  dot: { borderRadius: 4, height: 8, width: 8 },
  fill: { borderRadius: 3, height: 5 },
  pill: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingVertical: 6 },
  segment: { borderRadius: 2, flex: 1, height: 4 },
  segments: { flexDirection: 'row', gap: 4, marginTop: space.xs },
  round: { alignItems: 'center', borderWidth: 1, justifyContent: 'center' },
  track: { borderRadius: 3, height: 5, marginTop: space.xs, overflow: 'hidden' },
});
