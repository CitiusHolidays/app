import { SkeletonBlock, SkeletonLine, SkeletonParagraph, SkeletonPill, SkeletonPulse, space, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';

/** The page about the place on its way: its opening words, the chips, then two sections. */
export function AboutSkeleton({ label }: { label: string }) {
  const theme = useAppTheme();
  return (
    <SkeletonPulse>
      <View accessibilityLabel={label} accessible>
        <SkeletonLine width="94%" />
        <SkeletonLine width="88%" />
        <SkeletonLine width="60%" />
        <View style={styles.chips}>
          <SkeletonPill paddingVertical={11} width={190} />
          <SkeletonPill paddingVertical={11} width={120} />
        </View>
        {['first', 'second'].map((key, index) => (
          <View key={key} style={[styles.section, index ? { borderTopColor: theme.color.line, borderTopWidth: StyleSheet.hairlineWidth } : null]}>
            <View style={styles.heading}>
              <SkeletonBlock style={styles.icon} />
              <SkeletonLine variant="section" width={170} />
            </View>
            <SkeletonParagraph />
          </View>
        ))}
      </View>
    </SkeletonPulse>
  );
}

/** The place's name over the header's photo, before it is known. */
export function PlaceNameSkeleton() {
  return <SkeletonLine dark variant="hero" width="50%" />;
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', gap: space.sm, paddingBottom: 10, paddingTop: 28 },
  heading: { alignItems: 'center', flexDirection: 'row', gap: space.md, marginBottom: space.sm },
  icon: { height: 26, width: 26 },
  section: { paddingBottom: 22, paddingTop: space.lg },
});
