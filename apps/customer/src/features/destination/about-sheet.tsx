import type { DestinationInfo, DestinationSection } from '@citius/backend/customer';
import { face, space, Text, useAppTheme, useLargeText } from '@citius/ui';
import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { useI18n } from '@/i18n/i18n';

import { InfoSection } from './info-section';
import { SectionChips } from './section-chips';
import type { useSectionJump } from './use-section-jump';

/**
 * Holds the chips under the bar once the page has carried them there, so a jump is always in reach.
 * `top` is where the row starts in the page. At large text the row is too tall to keep, and scrolls
 * away with the rest.
 */
function StickyRow({ bar, children, onHeight, scrollY, sheetAt }: { bar: number; children: ReactNode; onHeight: (height: number) => void; scrollY: SharedValue<number>; sheetAt: number }) {
  const theme = useAppTheme();
  const held = !useLargeText();
  const [top, setTop] = useState<number | null>(null);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: held && top !== null ? Math.max(0, scrollY.get() - (sheetAt + top - bar)) : 0 }] }));
  return (
    <Animated.View
      onLayout={({ nativeEvent: { layout } }) => {
        setTop(layout.y);
        onHeight(held ? layout.height : 0);
      }}
      testID="about-chips"
      style={[styles.chips, { backgroundColor: theme.color.paper, marginHorizontal: -theme.frame }, style]}
    >
      {children}
    </Animated.View>
  );
}

/** Everything Citius says about the place, as one page: its welcome, this trip's own note, then the sections. */
export function AboutSheet({
  bar,
  destination,
  info,
  keys,
  onChipsHeight,
  reader: { heading, jump, lit, place, scrollY },
  sections,
  sheetAt,
}: {
  /** The height of the bar the chips stop under. */
  bar: number;
  destination: string;
  info: DestinationInfo;
  /** One for each section, in order. */
  keys: readonly string[];
  onChipsHeight: (height: number) => void;
  reader: ReturnType<typeof useSectionJump>;
  sections: readonly DestinationSection[];
  /** Where this sheet's words start in the page. */
  sheetAt: number;
}) {
  const theme = useAppTheme();
  const { date, t } = useI18n();
  const intro = info.intro.trim();
  const note = info.tripNote?.trim();
  return (
    <View>
      {intro ? <Text>{intro}</Text> : null}
      {note ? (
        <View style={[styles.note, { backgroundColor: theme.color.fill, borderRadius: theme.radius.inner, marginTop: intro ? space.lg : 0 }]}>
          <Text accessibilityRole="header" style={face(theme, 'semibold')} variant="secondary">
            {t('about.forTrip')}
          </Text>
          <Text variant="secondary">{note}</Text>
        </View>
      ) : null}
      {sections.length > 1 ? (
        <StickyRow bar={bar} onHeight={onChipsHeight} scrollY={scrollY} sheetAt={sheetAt}>
          <SectionChips lit={lit} keys={keys} onJump={jump} sections={sections} />
        </StickyRow>
      ) : null}
      {sections.map((section, index) => (
        <View key={keys[index]} onLayout={(event) => place(index, sheetAt + event.nativeEvent.layout.y)}>
          <InfoSection destination={destination} heading={heading(index)} ruled={index > 0 && sections[index - 1]?.kind !== 'emergencyNumbers'} section={section} />
        </View>
      ))}
      <Text style={styles.updated} tone="quiet" variant="label">
        {t('common.updatedAt', { time: date(info.updatedAt, true) })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // Over the sections that pass under it.
  chips: { marginTop: space.lg + 2, zIndex: 1 },
  note: { gap: space.xs, paddingHorizontal: space.md + 2, paddingVertical: space.md },
  updated: { paddingTop: space.xs },
});
