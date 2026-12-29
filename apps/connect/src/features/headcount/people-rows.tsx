import { Button, haptic, Icon, type IconNames, PressableScale, space, Text, useAppTheme } from '@citius/ui';
import { type ComponentRef, memo, type Ref } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { SeatMark } from '@/components/shapes';
import type { RosterEntry } from '@/features/trip-pack/trip-pack';
import { logEvent } from '@/lib/safe-log';

import { childLine, type GroupDone } from './count-words';
import { isRoomy, LINK_HEIGHT } from './headcount-layout';

/** The seat in a row: one of the coach's own, larger when a few people share the height. */
const SEAT = { normal: 29, roomy: 38 };

/** What a screen reader is put on. `PressableScale` hands a ref on to its Pressable, but its props do not name it. */
type Place = Ref<ComponentRef<typeof View>>;
const placed = (ref: Place | undefined) => ({ ref });

function call(phone: string) {
  haptic('light');
  void Linking.openURL(`tel:${phone}`).catch((error: unknown) => logEvent('call.open-failed', error));
}

/**
 * One traveller to mark. The row is the checkbox and the call button stands apart from it, so a tap
 * on one is never the other. Memoized: a mark draws the marked row again and no other. The seat
 * lights at once, with no animation: this list is tapped hundreds of times a day.
 */
export const SeatRow = memo(function SeatRow({ entry, height, here, onToggle, place, where = null }: { entry: RosterEntry; height: number; here: boolean; onToggle: (entry: RosterEntry) => void; place?: Place; /** "K03, to mark", in a name search. */ where?: string | null }) {
  const theme = useAppTheme();
  const roomy = isRoomy(height);
  const child = childLine(entry);
  const under = where ?? child;
  return (
    <View style={[styles.row, { borderBottomColor: theme.color.line }]}>
      <PressableScale
        accessibilityLabel={under ? `${entry.name}, ${under}` : entry.name}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: here }}
        onPress={() => onToggle(entry)}
        outerStyle={styles.grow}
        {...placed(place)}
        style={[styles.mark, { gap: roomy ? space.md : space.sm + 1, minHeight: height }]}
      >
        <SeatMark here={here} size={roomy ? SEAT.roomy : SEAT.normal} />
        <View style={styles.grow}>
          <Text tone={here ? 'quiet' : 'ink'} variant="rowTitle">
            {entry.name}
          </Text>
          {under ? (
            <Text tabular tone="quiet" variant="secondary">
              {under}
            </Text>
          ) : null}
        </View>
      </PressableScale>
      {/* Someone here needs no call, but the button's room stays, so a mark never wraps a name again. */}
      {entry.phone && !child ? (
        <View accessibilityElementsHidden={here} importantForAccessibility={here ? 'no-hide-descendants' : 'auto'} pointerEvents={here ? 'none' : 'auto'} style={here ? styles.unseen : null}>
          <PressableScale accessibilityHint="Opens the phone app" accessibilityLabel={`Call ${entry.name}`} accessibilityRole="button" disabled={here} onPress={() => call(entry.phone)} style={styles.call}>
            <Icon color={theme.color.link} ios="phone" md="call" scaleWithText size={21} />
          </PressableScale>
        </View>
      ) : null}
    </View>
  );
});

/** A line of words to press, with its arrow: to the people marked here, or back from them. */
export function ListLink({ back = false, onPress, place, text }: { back?: boolean; onPress: () => void; place?: Place; text: string }) {
  const theme = useAppTheme();
  const icon: IconNames = back ? { ios: 'chevron.left', md: 'chevron_left' } : { ios: 'chevron.right', md: 'chevron_right' };
  const arrow = <Icon color={theme.color.link} ios={icon.ios} md={icon.md} scaleWithText size={15} weight="semibold" />;
  return (
    <PressableScale accessibilityLabel={text} accessibilityRole="button" onPress={onPress} {...placed(place)} style={[styles.link, back ? [styles.back, { borderBottomColor: theme.color.line }] : null]}>
      {back ? arrow : null}
      <Text style={styles.shrink} tabular tone="link" variant="bodyStrong">
        {text}
      </Text>
      {back ? null : arrow}
    </PressableScale>
  );
}

/** Words in the names' place: a title and a line. */
export function ListWords({ place, quiet = false, text, title }: { place?: Place; quiet?: boolean; text: string; title: string }) {
  return (
    <View accessibilityLiveRegion={quiet ? 'none' : 'polite'} style={styles.words}>
      <View accessibilityLabel={title} accessibilityRole="header" accessible ref={place}>
        <Text variant="section">{title}</Text>
      </View>
      <Text tabular tone="quiet" variant="secondary">
        {text}
      </Text>
    </View>
  );
}

/** Everyone in this coach is marked: what comes next, and the way back to a mistake. */
export function DoneWords({ busy, done, onAction, onMarked, place, quiet }: { busy: boolean; done: GroupDone; onAction: (action: NonNullable<GroupDone['action']>) => void; onMarked: () => void; place?: Place; quiet?: boolean }) {
  const { action } = done;
  return (
    <View testID="group-done">
      <ListWords place={place} quiet={quiet} text={done.text} title={done.title} />
      {action ? (
        <View style={styles.action}>
          <Button busy={action.kind === 'refresh' && busy} label={action.label} onPress={() => onAction(action)} />
        </View>
      ) : null}
      {done.marked ? <ListLink onPress={onMarked} text={done.marked} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  action: { paddingBottom: space.xs + 2, paddingTop: space.lg + 2 },
  back: { borderBottomWidth: StyleSheet.hairlineWidth },
  // Its glyph ends at the row's edge; the target reaches past it.
  call: { alignItems: 'center', height: 46, justifyContent: 'center', marginRight: -10, width: 44 },
  grow: { flex: 1 },
  link: { alignItems: 'center', flexDirection: 'row', gap: 6, minHeight: LINK_HEIGHT },
  mark: { alignItems: 'center', flexDirection: 'row', paddingVertical: 5 },
  row: { alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row' },
  shrink: { flexShrink: 1 },
  unseen: { opacity: 0 },
  words: { gap: space.sm, paddingTop: space.sm },
});
