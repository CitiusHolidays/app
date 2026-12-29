import { PlaceholderBar, SkeletonBlock, space, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

import { PANEL_WIDTH, ROW_LEAST } from './headcount-layout';

/**
 * Stand-ins for the coach's panel and the names while today's record is read from the phone, at
 * their real places and sizes. The coaches' names need only the saved trip, so they are real from
 * the start, with a bar where each count goes.
 */

/** Rows drawn while the record loads: enough to fill the first screen. */
const MAX_ROWS = 8;

/** Where "4 to mark" goes under a coach's name in the picker. */
export function CountPlaceholder() {
  return (
    <View style={styles.count}>
      <PlaceholderBar role="meta" width="100%" />
    </View>
  );
}

/** The navy panel: standing beside the names, or the strip above them. */
export function HeroSkeleton({ strip = false }: { strip?: boolean }) {
  const theme = useAppTheme();
  return (
    <View
      accessibilityLabel="Loading today's headcount"
      accessible
      style={[strip ? styles.strip : styles.panel, { backgroundColor: theme.color.panel, borderRadius: theme.radius.card }]}
    >
      <SkeletonBlock dark style={strip ? styles.lying : styles.standing} />
      <SkeletonBlock dark style={styles.figure} />
    </View>
  );
}

/** The first names, each with its seat. */
export function RowsSkeleton({ rows }: { rows: number }) {
  const theme = useAppTheme();
  return (
    <View importantForAccessibility="no-hide-descendants">
      {Array.from({ length: Math.min(rows, MAX_ROWS) }, (_, index) => (
        <View key={index} style={[styles.row, { borderBottomColor: theme.color.line }]}>
          <SkeletonBlock style={styles.seat} />
          <View style={styles.name}>
            <PlaceholderBar role="rowTitle" width="65%" />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  count: { paddingVertical: 2, width: 56 },
  figure: { height: 40, width: 64 },
  lying: { height: 58, width: 190 },
  name: { flex: 1 },
  panel: { alignItems: 'center', justifyContent: 'space-between', paddingBottom: space.xl, paddingTop: space.xxl, width: PANEL_WIDTH },
  row: { alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: space.sm + 1, minHeight: ROW_LEAST },
  seat: { height: 40, width: 29 },
  standing: { flexShrink: 1, height: 340, width: 96 },
  strip: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 94, paddingHorizontal: space.lg },
});
