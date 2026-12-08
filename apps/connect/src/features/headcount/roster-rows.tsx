import { Avatar, ListCardCell, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { MarkShape, Meter } from '@/components/shapes';
import type { RosterEntry } from '@/features/trip-pack/trip-pack';

import { type BusTally, captionCount, type Meter as MeterValue } from './roster-groups';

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

/**
 * A bus's caption above its card (pick 22): its name, and how many are here in words beside its
 * status meter. Under them, when given, the bus's departure window and a note (the Trip tab's
 * passport window). Headcount and the Trip tab's roster draw this same caption. Without a meter
 * (today's count not read yet) it says how many travel instead, so it never shows a false 0.
 */
export const BusCaption = memo(function BusCaption({
  first,
  meter,
  note,
  tally,
  window,
}: {
  first: boolean;
  meter: MeterValue | null;
  note?: string | null;
  tally: BusTally;
  window?: string | null;
}) {
  const count = captionCount(tally, meter);
  return (
    <View
      accessibilityLabel={[tally.label, count, window, note].filter(Boolean).join(', ')}
      accessibilityRole="header"
      accessible
      style={first ? styles.captionFirst : styles.caption}
    >
      <View style={styles.captionTop}>
        <Text numberOfLines={1} style={styles.shrink} tone="muted" variant="label">
          {tally.label}
        </Text>
        <View style={styles.captionCount}>
          <Text tabular tone={meter?.tone === 'all' ? 'success' : 'muted'} variant="label">
            {count}
          </Text>
          {meter ? <Meter meter={meter} size="small" /> : null}
        </View>
      </View>
      {window ? (
        <Text tabular tone="muted" variant="secondary">
          {window}
        </Text>
      ) : null}
      {note ? (
        <Text tone="muted" variant="secondary">
          {note}
        </Text>
      ) : null}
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
  caption: { gap: 2, paddingBottom: space.sm, paddingHorizontal: space.xs, paddingTop: space.xl - 4 },
  captionFirst: { gap: 2, paddingBottom: space.sm, paddingHorizontal: space.xs },
  captionTop: { alignItems: 'center', flexDirection: 'row', gap: space.md, justifyContent: 'space-between' },
  captionCount: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.md, paddingVertical: space.md },
  shrink: { flexShrink: 1 },
  text: { flex: 1, gap: 2 },
});
