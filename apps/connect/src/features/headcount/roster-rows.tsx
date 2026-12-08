import { Avatar, ListCardCell, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { MarkShape, Meter } from '@/components/shapes';
import type { RosterEntry } from '@/features/trip-pack/trip-pack';

import type { BusTally, Meter as MeterValue } from './roster-groups';

/**
 * The headcount roster, grouped with the shape at the edge: bus captions with a status meter
 * (pick 22), and each row's state as a shape at the thumb's edge (pick 19), a filled check or a
 * dashed ring. Each row is memoized with no JS animation: a tap redraws the tapped row alone, and
 * the shape's cross-fade runs on the UI thread. Rows stay 44pt and up for a thumb in a hurry.
 */

const META_SEPARATOR = ' · ';

function metaOf(entry: RosterEntry) {
  return entry.guestType || '';
}

/** A bus's caption above its card: name, count and its meter. */
export const BusCaption = memo(function BusCaption({ first, meter, tally }: { first: boolean; meter: MeterValue; tally: BusTally }) {
  return (
    <View
      accessibilityLabel={`${tally.label}, ${tally.here} of ${tally.total} here`}
      accessibilityRole="header"
      accessible
      style={[styles.caption, { paddingTop: first ? 0 : space.xl - 4 }]}
    >
      <Text numberOfLines={1} style={styles.shrink} tone="muted" variant="label">
        {tally.label}
      </Text>
      <View style={styles.captionCount}>
        <Text tabular tone={meter.tone === 'all' ? 'success' : 'muted'} variant="label">
          {meter.tone === 'all' ? `All ${tally.total} here` : `${tally.here} of ${tally.total} here`}
        </Text>
        <Meter meter={meter} size="small" />
      </View>
    </View>
  );
});

interface RowProps {
  entry: RosterEntry;
  here: boolean;
  last: boolean;
  onPress: () => void;
}

function GroupedRow({ entry, here, last, onPress }: RowProps) {
  const theme = useAppTheme();
  const meta = metaOf(entry);
  return (
    <PressableScale accessibilityLabel={entry.name} accessibilityRole="checkbox" accessibilityState={{ checked: here }} onPress={onPress}>
      <View style={[styles.row, { borderBottomColor: theme.color.rule, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, minHeight: 64 }]}>
        <Avatar name={entry.name} />
        <View style={styles.text}>
          <Text numberOfLines={2} variant="rowTitle">
            {entry.name}
          </Text>
          <Text numberOfLines={1} tone={here ? 'success' : 'muted'} variant="secondary">
            {[here ? 'Here' : 'Not marked', meta].filter(Boolean).join(META_SEPARATOR)}
          </Text>
        </View>
        <MarkShape here={here} size={30} />
      </View>
    </PressableScale>
  );
}

/**
 * One traveller, in its slice of its bus's card. Memoized: a tap changes `here` for the tapped
 * traveller only, so only that row draws again, however long the list.
 */
export const TravellerCell = memo(function TravellerCell({
  entry,
  first,
  here,
  last,
  onToggle,
}: {
  entry: RosterEntry;
  first: boolean;
  here: boolean;
  last: boolean;
  onToggle: (entry: RosterEntry) => void;
}) {
  return (
    <ListCardCell first={first} last={last}>
      <GroupedRow entry={entry} here={here} last={last} onPress={() => onToggle(entry)} />
    </ListCardCell>
  );
});

const styles = StyleSheet.create({
  caption: { alignItems: 'center', flexDirection: 'row', gap: space.md, justifyContent: 'space-between', paddingBottom: space.sm, paddingHorizontal: space.xs },
  captionCount: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.md, paddingVertical: space.md },
  shrink: { flexShrink: 1 },
  text: { flex: 1, gap: 2 },
});
