import type { DestinationSection } from '@citius/backend/customer';
import { face, Icon, PressableScale, space, Text, useAppTheme, useLargeText, useReducedMotion } from '@citius/ui';
import { type ComponentRef, useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useI18n } from '@/i18n/i18n';

import { chipOrder, sectionIcon, sectionTitle } from './info';

/** One section's chip: filled while its section is the one being read. */
function Chip({ on, onLeft, onPress, section }: { on: boolean; onLeft: (left: number) => void; onPress: () => void; section: DestinationSection }) {
  const theme = useAppTheme();
  const large = useLargeText();
  const { width } = useWindowDimensions();
  const title = sectionTitle(useI18n().t, section);
  return (
    <View onLayout={(event) => onLeft(event.nativeEvent.layout.x)}>
      <PressableScale
        accessibilityLabel={title}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        onPress={onPress}
        style={[
          styles.chip,
          {
            backgroundColor: on ? theme.color.fill : theme.color.raised,
            borderColor: theme.color.line,
            borderRadius: large ? theme.radius.inner : theme.radius.pill,
            maxWidth: width - 2 * theme.frame,
          },
        ]}
      >
        {large ? null : <Icon color={theme.color.link} {...sectionIcon(section.kind)} size={20} />}
        <Text style={[styles.label, face(theme, on ? 'semibold' : 'medium')]} tone={on ? 'chosen' : 'ink'} variant="secondary">
          {title}
        </Text>
      </PressableScale>
    </View>
  );
}

/**
 * A row of chips, one for each section, emergency numbers first. The one being read is filled and
 * slides into view. `lit` and `onJump` count sections in the page's order. A page has a handful of
 * sections, so the row draws them all.
 */
export function SectionChips({ keys, lit, onJump, sections }: { keys: readonly string[]; lit: number | null; onJump: (section: number) => void; sections: readonly DestinationSection[] }) {
  const { frame } = useAppTheme();
  const reduced = useReducedMotion();
  const row = useRef<ComponentRef<typeof ScrollView>>(null);
  const lefts = useRef(new Map<string, number>());
  useEffect(() => {
    const left = lit === null ? 0 : lefts.current.get(keys[lit]!);
    if (left !== undefined) row.current?.scrollTo({ animated: !reduced, x: Math.max(0, left - frame) });
  }, [frame, keys, lit, reduced]);
  const chips = chipOrder(sections).map((index) => {
    const section = sections[index]!;
    const key = keys[index]!;
    return (
      <Chip
        key={key}
        on={index === lit}
        onLeft={(left) => {
          lefts.current.set(key, left);
        }}
        onPress={() => onJump(index)}
        section={section}
      />
    );
  });
  return (
    <ScrollView contentContainerStyle={[styles.row, { paddingHorizontal: frame }]} horizontal ref={row} showsHorizontalScrollIndicator={false}>
      {chips}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  chip: { alignItems: 'center', borderWidth: 1, flexDirection: 'row', gap: 7, minHeight: 44, paddingLeft: space.md, paddingRight: 15, paddingVertical: space.xs },
  label: { flexShrink: 1 },
  row: { gap: space.sm, paddingVertical: 10 },
});
