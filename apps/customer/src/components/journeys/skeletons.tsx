import { SkeletonLine as Line, SkeletonPill as Pill, SkeletonPulse as Pulse, space, Text, useAppTheme } from '@citius/ui';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Journeys while the first answer is on its way (board pick 31), drawn as the cover the lead trip
 * will be: the screen's date and title at the top (real text, so the header never leaves while
 * trips load), the timing, name, dates and chips on the foot, and the paper lip, so nothing moves
 * when the trips land. The bars breathe while a 3G answer is on its way. A photo-shaped block in
 * the theme's skeleton colours on paper (the night layer only in dark mode, where the photo's
 * ground is already dark).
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
  chips: { flexDirection: 'row', gap: space.sm, paddingTop: space.xs },
  cover: { justifyContent: 'space-between' },
});
