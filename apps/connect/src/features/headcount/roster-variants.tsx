import { Avatar, ListCardCell, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { MarkShape, Meter, TrailMeter } from '@/components/shapes';
import type { VariantOf } from '@/features/specimens/variants';
import type { RosterEntry } from '@/features/trip-pack/trip-pack';

import type { BusTally, Meter as MeterValue } from './roster-groups';

/**
 * The headcount roster's three takes (Phase 3 specimens; the losers go with their branch here):
 * - A, grouped with the shape at the edge: bus captions with a status meter (pick 22), and each
 *   row's state as a shape at the thumb's edge (pick 19), a filled check or a dashed ring.
 * - B, signal rows (pick 22 as drawn): the shape rides on the avatar, a marked row takes a pale
 *   fill, and a meter at the edge shows the traveller's last three stops today.
 * - C, compact: one line per traveller, shape first, for very big groups.
 * Every take is one memoized row with no JS animation: a tap redraws the tapped row alone, and the
 * shape's cross-fade runs on the UI thread. Rows stay 44pt and up for a thumb in a hurry.
 */
export type RosterVariant = VariantOf<'roster'>;

const META_SEPARATOR = ' · ';

function metaOf(entry: RosterEntry) {
  return entry.guestType || '';
}

/** A bus's caption above its card: name, count and its meter. */
export const BusCaption = memo(function BusCaption({ first, meter, tally, variant }: { first: boolean; meter: MeterValue; tally: BusTally; variant: RosterVariant }) {
  return (
    <View
      accessibilityLabel={`${tally.label}, ${tally.here} of ${tally.total} here`}
      accessibilityRole="header"
      accessible
      style={[styles.caption, { paddingTop: first ? 0 : variant === 'C' ? space.lg : space.xl - 4 }]}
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
  /** Today's last three stops for this traveller (`stopTrail`), for take B. */
  trail: string;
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

function SignalRow({ entry, here, last, onPress, trail }: RowProps) {
  const theme = useAppTheme();
  const meta = [metaOf(entry), entry.batchLabel].filter(Boolean).join(META_SEPARATOR);
  return (
    <PressableScale accessibilityLabel={entry.name} accessibilityRole="checkbox" accessibilityState={{ checked: here }} onPress={onPress}>
      <View style={[styles.signalOuter, { borderBottomColor: theme.color.rule, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth }]}>
        <View style={[styles.row, styles.signalRow, { backgroundColor: here ? theme.color.successSoft : 'transparent', borderRadius: theme.radius.control }]}>
          <View>
            <Avatar name={entry.name} size={AVATAR} />
            <View style={[styles.avatarShape, { backgroundColor: theme.color.card }]}>
              <MarkShape here={here} size={BADGE - 4} />
            </View>
          </View>
          <View style={styles.text}>
            <Text numberOfLines={2} variant="rowTitle">
              {entry.name}
            </Text>
            {meta ? (
              <Text numberOfLines={1} tone="muted" variant="secondary">
                {meta}
              </Text>
            ) : null}
          </View>
          <View style={styles.signalEnd}>
            <TrailMeter trail={trail} />
            <Text tone={here ? 'success' : 'muted'} variant="meta">
              {here ? 'Here' : 'Not yet'}
            </Text>
          </View>
        </View>
      </View>
    </PressableScale>
  );
}

function CompactRow({ entry, here, last, onPress }: RowProps) {
  const theme = useAppTheme();
  return (
    <PressableScale accessibilityLabel={entry.name} accessibilityRole="checkbox" accessibilityState={{ checked: here }} onPress={onPress}>
      <View style={[styles.row, { borderBottomColor: theme.color.rule, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, minHeight: 52, paddingVertical: space.sm }]}>
        <MarkShape here={here} size={26} />
        <Text numberOfLines={1} style={styles.text} variant="bodyStrong">
          {entry.name}
        </Text>
        {metaOf(entry) ? (
          <Text numberOfLines={1} style={styles.compactMeta} tone="muted" variant="meta">
            {metaOf(entry)}
          </Text>
        ) : null}
      </View>
    </PressableScale>
  );
}

/**
 * One traveller, in its slice of its bus's card. Memoized: a tap changes `here` (and take B's
 * trail) for the tapped traveller only, so only that row draws again, however long the list.
 */
export const TravellerCell = memo(function TravellerCell({
  entry,
  first,
  here,
  last,
  onToggle,
  trail,
  variant,
}: {
  entry: RosterEntry;
  first: boolean;
  here: boolean;
  last: boolean;
  onToggle: (entry: RosterEntry) => void;
  trail: string;
  variant: RosterVariant;
}) {
  const props: RowProps = { entry, here, last, onPress: () => onToggle(entry), trail };
  return (
    <ListCardCell first={first} last={last}>
      {variant === 'B' ? <SignalRow {...props} /> : variant === 'C' ? <CompactRow {...props} /> : <GroupedRow {...props} />}
    </ListCardCell>
  );
});

/**
 * The signal row's badge sits on the avatar's rim at the bottom right: its centre on the diagonal,
 * a third of it over the circle, so the initials stay clear.
 */
const AVATAR = 40;
const BADGE = 18;
/** How far the badge reaches past the avatar's box: its centre is (R + r − overlap) out along the diagonal. */
const BADGE_OUT = (AVATAR / 2 + BADGE / 2 - BADGE / 3) / Math.SQRT2 + BADGE / 2 - AVATAR / 2;

const styles = StyleSheet.create({
  avatarShape: {
    alignItems: 'center',
    borderRadius: BADGE / 2,
    bottom: -BADGE_OUT,
    height: BADGE,
    justifyContent: 'center',
    position: 'absolute',
    right: -BADGE_OUT,
    width: BADGE,
  },
  caption: { alignItems: 'center', flexDirection: 'row', gap: space.md, justifyContent: 'space-between', paddingBottom: space.sm, paddingHorizontal: space.xs },
  captionCount: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  compactMeta: { flexShrink: 0, maxWidth: '35%' },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.md, paddingVertical: space.md },
  shrink: { flexShrink: 1 },
  signalEnd: { alignItems: 'flex-end', gap: 4 },
  signalOuter: { paddingVertical: 4 },
  signalRow: { marginHorizontal: -space.sm, minHeight: 64, paddingHorizontal: space.sm },
  text: { flex: 1, gap: 2 },
});
