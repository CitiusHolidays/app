import { Avatar, ListCardCell, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { MarkShape } from '@/components/shapes';
import { WrappingTitle } from '@/components/wrapping-title';
import { useLargeText } from '@/lib/large-text';
import type { RosterEntry } from '@/features/trip-pack/trip-pack';

import { type BusTally, captionCount, type Meter as MeterValue, rosterCaption } from './roster-groups';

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
 * A bus's caption above its rows (pick 22, Direction A): its name and how many are here, one
 * quiet line ("B01 · 9 of 160 here"; the tick bar above draws the meter). On the Trip tab's
 * `roster` it reads as mockup A's ("B01 · 160 travellers · 9 here"), and the bus's departure window
 * and passport note are heard, not drawn: the one line stays one line. Headcount and the Trip tab's
 * roster draw this same caption. Without a meter (today's count not read yet) it says how many
 * travel instead, so it never shows a false 0.
 */
export const BusCaption = memo(function BusCaption({
  first,
  meter,
  note,
  roster = false,
  tally,
  window,
}: {
  first: boolean;
  meter: MeterValue | null;
  note?: string | null;
  roster?: boolean;
  tally: BusTally;
  window?: string | null;
}) {
  // At large text the count goes under the bus's name, which keeps the whole width and may wrap.
  const large = useLargeText();
  const count = captionCount(tally, meter);
  if (roster) return <RosterCaption first={first} meter={meter} note={note} tally={tally} window={window} />;
  return (
    <View
      accessibilityLabel={[tally.label, count, window, note].filter(Boolean).join(', ')}
      accessibilityRole="header"
      accessible
      style={first ? styles.captionFirst : styles.caption}
    >
      <View style={large ? styles.captionStack : styles.captionTop}>
        <Text numberOfLines={large ? undefined : 1} style={styles.shrink} tabular tone="quiet" variant="label">
          {tally.label}
          <Text tabular tone={meter?.tone === 'all' ? 'success' : 'quiet'} variant="label">
            {` · ${count}`}
          </Text>
        </Text>
      </View>
      {window || note ? (
        <Text tabular tone="quiet" variant="meta">
          {[window, note].filter(Boolean).join(' · ')}
        </Text>
      ) : null}
    </View>
  );
});

/** The Trip tab's one-line caption (see `BusCaption`). */
function RosterCaption({ first, meter, note, tally, window }: { first: boolean; meter: MeterValue | null; note?: string | null; tally: BusTally; window?: string | null }) {
  const large = useLargeText();
  const line = rosterCaption(tally, meter);
  return (
    <View accessibilityLabel={[line, window, note].filter(Boolean).join(', ')} accessibilityRole="header" accessible style={first ? styles.captionFirst : styles.caption}>
      <Text numberOfLines={large ? undefined : 1} tabular tone={meter?.tone === 'all' ? 'success' : 'quiet'} variant="label">
        {line}
      </Text>
    </View>
  );
}

/**
 * A row to mark (the headcount's, and an announcement's "who has seen it"): the name with its
 * state in words under it, and the state as a shape at the thumb's edge. A checkbox to screen
 * readers. `animate` cross-fades the shape, for a list marked now and then (R8, F13).
 */
export function MarkRow({
  animate = false,
  here,
  last,
  name,
  onPress,
  status,
}: {
  animate?: boolean;
  here: boolean;
  last: boolean;
  name: string;
  onPress: () => void;
  /** The state in words ("Here · Adult", "Not yet"), in success when `here`. */
  status: string;
}) {
  const theme = useAppTheme();
  const large = useLargeText();
  const edge = { borderBottomColor: theme.color.line, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth };
  const words = (
    <View style={large ? styles.textStacked : styles.text}>
      <WrappingTitle numberOfLines={large ? undefined : 2}>{name}</WrappingTitle>
      <Text numberOfLines={large ? undefined : 1} tone={here ? 'success' : 'quiet'} variant="secondary">
        {status}
      </Text>
    </View>
  );
  const mark = <MarkShape animate={animate} here={here} size={30} />;
  return (
    <PressableScale accessibilityLabel={name} accessibilityRole="checkbox" accessibilityState={{ checked: here }} onPress={onPress}>
      {large ? (
        // Large text: the face and the mark share the top line, and the name has the whole width under
        // them, so a long name wraps between words ("Aanya / Testguest") instead of being cut.
        <View style={[styles.stacked, edge]}>
          <View style={styles.stackedTop}>
            <Avatar name={name} />
            {mark}
          </View>
          {words}
        </View>
      ) : (
        <View style={[styles.row, edge]}>
          <Avatar name={name} />
          {words}
          {mark}
        </View>
      )}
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
      <MarkRow
        here={here}
        last={last}
        name={entry.name}
        onPress={() => onToggle(entry)}
        status={[here ? 'Here' : 'Not marked', metaOf(entry)].filter(Boolean).join(META_SEPARATOR)}
      />
    </ListCardCell>
  );
});

const styles = StyleSheet.create({
  caption: { gap: 2, paddingBottom: space.sm, paddingHorizontal: space.xs, paddingTop: space.xl - 4 },
  captionFirst: { gap: 2, paddingBottom: space.sm, paddingHorizontal: space.xs },
  captionStack: { alignItems: 'flex-start', gap: 2 },
  captionTop: { alignItems: 'center', flexDirection: 'row', gap: space.md, justifyContent: 'space-between' },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 64, paddingVertical: space.md },
  shrink: { flexShrink: 1 },
  stacked: { gap: space.sm, minHeight: 64, paddingVertical: space.md },
  stackedTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  text: { flex: 1, gap: 2 },
  textStacked: { gap: 2 },
});
