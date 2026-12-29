import { SkeletonCircle as Circle, SkeletonLine as Line, SkeletonPulse as Pulse, space, Surface } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

/** The list while its trip is on its way: the count, then a traveller's card. The title above it is already the real one. */
export function ChecklistSkeleton({ label }: { label: string }) {
  return (
    <Pulse>
      <View accessibilityLabel={label} accessible style={{ gap: space.xl }}>
        <View style={{ gap: space.xs }}>
          <Line variant="figure" width="35%" />
          <Line variant="secondary" width="60%" />
        </View>
        <Surface style={{ gap: space.lg }}>
          <View style={styles.row}>
            <Circle size={34} />
            <Line variant="bodyStrong" width="45%" />
          </View>
          {[0, 1, 2].map((index) => (
            <View key={index} style={styles.row}>
              <Circle size={30} />
              <View style={styles.words}>
                <Line variant="bodyStrong" width="65%" />
                <Line variant="secondary" width="80%" />
              </View>
            </View>
          ))}
        </Surface>
      </View>
    </Pulse>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', columnGap: 14, flexDirection: 'row' },
  words: { flex: 1, gap: 2 },
});
