import { useAppTheme } from '@citius/ui';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { LinearGradient } from 'expo-linear-gradient';
import { type ReactElement, type RefObject, useLayoutEffect, useRef } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import type { RosterEntry } from '@/features/trip-pack/trip-pack';
import { clearOf } from '@/lib/clear';

import type { GroupDone } from './count-words';
import { heightOf, type ListRow } from './list-rows';
import { offsetAfterFold } from './marked-fold';
import { DoneWords, ListLink, ListWords, SeatRow } from './people-rows';

/** How much of the list's foot fades while there is more under it. */
const FADE = 30;
/** Less than this under the foot is the end of the list. */
const AT_END = 6;

/** The rows as they will be, and how tall a person's row will be then. */
export interface NextRows {
  height: number;
  rows: readonly ListRow[];
}

/**
 * Keeps the first name in view where it is when rows leave, arrive or move. `hold` measures the rows
 * while they are still drawn; the list is scrolled as the new ones are, before they show.
 */
export function useListPlace() {
  /** The rows on screen now. */
  const shown = useRef<NextRows>({ height: 0, rows: [] });
  const list = useRef<FlashListRef<ListRow>>(null);
  const wanted = useRef<number | null>(null);
  useLayoutEffect(() => {
    const offset = wanted.current;
    if (offset === null) return;
    wanted.current = null;
    list.current?.scrollToOffset({ animated: false, offset });
  });
  const hold = (next: NextRows, leaving: ReadonlySet<string>) => {
    const drawn = list.current;
    if (!drawn) return;
    const { height, rows } = shown.current;
    const first = drawn.getFirstItemOffset();
    const frames = rows.flatMap((row, index) => {
      const at = drawn.getLayout(index);
      return at ? [{ height: at.height, id: row.key, y: first + at.y }] : [];
    });
    const known = new Map(frames.map((frame) => [frame.id, frame.height]));
    const after = next.rows.map((row) => {
      const least = heightOf(row, next.height);
      const now = known.get(row.key) ?? 0;
      // A long name makes its row taller than the rest, and it stays so.
      return { height: now > height ? Math.max(now, least) : least, id: row.key };
    });
    const contentHeight = first + frames.reduce((sum, frame) => sum + frame.height, 0);
    wanted.current = offsetAfterFold({ after, contentHeight, leaving, offset: drawn.getAbsoluteLastScrollOffset(), rows: frames, viewport: drawn.getWindowSize().height });
  };
  const toTop = () => {
    wanted.current = 0;
  };
  const remember = (now: NextRows) => {
    shown.current = now;
  };
  return { hold, list, remember, toTop };
}

export interface PeopleListProps {
  /** What scrolls away over the names: the strip layout's picker, line and coach. */
  header?: ReactElement;
  /** A person's row is at least this tall. */
  height: number;
  /** The list reaches this far to each side, so its rows pass under the screen's edge. */
  inset: { left: number; right: number };
  listRef: RefObject<FlashListRef<ListRow> | null>;
  onAction: (action: NonNullable<GroupDone['action']>) => void;
  onLeft: () => void;
  onMarked: () => void;
  onScrolled: () => void;
  onToggle: (entry: RosterEntry) => void;
  onViewport: (height: number) => void;
  present: ReadonlySet<string>;
  refreshing: boolean;
  rows: readonly ListRow[];
}

const keyOf = (row: ListRow) => row.key;
const kindOf = (row: ListRow) => row.kind;

/** The names. Only the rows near the screen are drawn, so a group of 300 opens at once. */
export function PeopleList({ header, height, inset, listRef, onAction, onLeft, onMarked, onScrolled, onToggle, onViewport, present, refreshing, rows }: PeopleListProps) {
  const theme = useAppTheme();
  const more = useSharedValue(0);
  const fade = useAnimatedStyle(() => ({ opacity: more.get() }));
  const size = useRef({ content: 0, offset: 0, viewport: 0 });
  const measure = (change: Partial<typeof size.current>) => {
    const now = Object.assign(size.current, change);
    more.set(now.content - now.offset - now.viewport > AT_END ? 1 : 0);
  };
  const scrolled = ({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }: NativeSyntheticEvent<NativeScrollEvent>) => {
    measure({ content: contentSize.height, offset: contentOffset.y, viewport: layoutMeasurement.height });
    onScrolled();
  };
  const draw = (row: ListRow) => {
    switch (row.kind) {
      case 'person':
        return <SeatRow entry={row.entry} height={height} here={present.has(row.entry.id)} onToggle={onToggle} where={row.where} />;
      case 'done':
        return <DoneWords busy={refreshing} done={row.done} onAction={onAction} onMarked={onMarked} />;
      case 'noMatch':
        return <ListWords text={row.text} title={row.title} />;
      default:
        return <ListLink back={row.kind === 'back'} onPress={row.kind === 'back' ? onLeft : onMarked} text={row.text} />;
    }
  };
  return (
    <View
      onLayout={(event) => {
        const viewport = event.nativeEvent.layout.height;
        measure({ viewport });
        onViewport(viewport);
      }}
      style={[styles.box, { marginLeft: -inset.left, marginRight: -inset.right }]}
    >
      <FlashList
        ListHeaderComponent={header}
        contentContainerStyle={{ paddingLeft: inset.left, paddingRight: inset.right }}
        data={rows}
        getItemType={kindOf}
        keyExtractor={keyOf}
        keyboardShouldPersistTaps="handled"
        // `useListPlace` keeps the place. The list's own way would move it a second time.
        maintainVisibleContentPosition={KEEP_OUT}
        onContentSizeChange={(_width, content) => measure({ content })}
        onScroll={scrolled}
        ref={listRef}
        renderItem={({ item }) => draw(item)}
        scrollEventThrottle={16}
        testID="people-list"
      />
      <Animated.View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[styles.fade, fade]}>
        <LinearGradient colors={[clearOf(theme.color.paper), theme.color.paper]} style={StyleSheet.absoluteFill} />
      </Animated.View>
    </View>
  );
}

const KEEP_OUT = { disabled: true };

const styles = StyleSheet.create({
  box: { flex: 1 },
  fade: { bottom: 0, height: FADE, left: 0, position: 'absolute', right: 0 },
});
