import { useAppTheme } from '@citius/ui';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { LinearGradient } from 'expo-linear-gradient';
import { type ComponentRef, type ReactElement, type RefObject, useCallback, useLayoutEffect, useRef } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import type { RosterEntry } from '@/features/trip-pack/trip-pack';
import { clearOf } from '@/lib/clear';

import type { GroupDone } from './count-words';
import { heightOf, type ListRow } from './list-rows';
import { type Aim, movedRows, offsetAfterFold } from './marked-fold';
import { type ReaderPlace, useReached } from './reader-place';
import { DoneWords, ListLink, ListWords, SeatRow } from './people-rows';

/** How much of the list's foot fades while there is more under it. */
const FADE = 30;
/** Less than this under the foot is the end of the list. */
const AT_END = 6;

const NOTHING_MOVED: ReadonlySet<string> = new Set();

/** The rows as they will be, and how tall a person's row will be then. */
export interface NextRows {
  height: number;
  rows: readonly ListRow[];
}

/**
 * Keeps the first name in view where it is when rows leave, arrive or move. `hold` measures the rows
 * while they are still drawn, and says which will move on the screen; the list is scrolled as the new
 * ones are, before they show.
 */
export function useListPlace() {
  /** The rows on screen now. */
  const shown = useRef<NextRows>({ height: 0, rows: [] });
  const list = useRef<FlashListRef<ListRow>>(null);
  const wanted = useRef<number | null>(null);
  const drawn = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const offset = wanted.current;
    if (offset === null) return;
    wanted.current = null;
    list.current?.scrollToOffset({ animated: false, offset });
    const settled = drawn.current;
    drawn.current = null;
    // The phone draws the rows and the scroll in the next frame; the one after it, they have been seen.
    if (settled) requestAnimationFrame(() => requestAnimationFrame(settled));
  });
  const hold = (next: NextRows, leaving: ReadonlySet<string>, keep: string | undefined, settled: () => void): ReadonlySet<string> => {
    const view = list.current;
    if (!view) return NOTHING_MOVED;
    const { height, rows } = shown.current;
    const first = view.getFirstItemOffset();
    const frames = rows.flatMap((row, index) => {
      const at = view.getLayout(index);
      return at ? [{ height: at.height, id: row.key, y: first + at.y }] : [];
    });
    const known = new Map(frames.map((frame) => [frame.id, frame.height]));
    let y = first;
    const after = next.rows.map((row) => {
      const least = heightOf(row, next.height);
      const now = known.get(row.key) ?? 0;
      // A long name makes its row taller than the rest, and it stays so.
      const frame = { height: now > height ? Math.max(now, least) : least, id: row.key, y };
      y += frame.height;
      return frame;
    });
    const contentHeight = first + frames.reduce((sum, frame) => sum + frame.height, 0);
    const offset = view.getAbsoluteLastScrollOffset();
    const then = offsetAfterFold({ after, contentHeight, keep, leaving, offset, rows: frames, viewport: view.getWindowSize().height });
    wanted.current = then;
    drawn.current = settled;
    return movedRows({ offset, rows: frames }, { offset: then, rows: after });
  };
  const toTop = () => {
    wanted.current = 0;
    drawn.current = null;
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
  /** A finger came down on a row; `alone` when no other is on the screen. */
  onDown: (row: string, alone: boolean, own: Aim | null) => Aim;
  /** A finger began to scroll the list. */
  onDragged: () => void;
  onLeft: () => void;
  onMarked: () => void;
  /** Whether a press on a link or button in the list is for it: not when it had only just come under the finger. */
  onMeant: (row: string, own: Aim | null) => boolean;
  onScrolled: () => void;
  /** `own` is what the finger on that row came down on; null when none did. */
  onToggle: (entry: RosterEntry, own: Aim | null) => void;
  onViewport: (height: number) => void;
  present: ReadonlySet<string>;
  reader: ReaderPlace;
  refreshing: boolean;
  rows: readonly ListRow[];
}

const keyOf = (row: ListRow) => row.key;
const kindOf = (row: ListRow) => row.kind;

/**
 * One row, and what a finger on it came down on. The phone's own hit test chose the view, so that is
 * the row drawn under the finger; the press comes later, when every finger has lifted, and the list
 * may draw this view for someone else by then.
 */
function TouchedRow({ height, here, onAction, onDown, onLeft, onMarked, onMeant, onToggle, reader, refreshing, row }: Pick<PeopleListProps, 'height' | 'onAction' | 'onDown' | 'onLeft' | 'onMarked' | 'onMeant' | 'onToggle' | 'reader' | 'refreshing'> & { here: boolean; row: ListRow }) {
  const own = useRef<Aim | null>(null);
  const place = useReached<ComponentRef<typeof View>>(reader, row.key);
  const toggle = useCallback((entry: RosterEntry) => onToggle(entry, own.current), [onToggle]);
  const ifMeant = (run: () => void) => () => {
    if (onMeant(row.key, own.current)) run();
  };
  const draw = () => {
    switch (row.kind) {
      case 'person':
        return <SeatRow entry={row.entry} height={height} here={here} onToggle={toggle} place={place} where={row.where} />;
      case 'done':
        return <DoneWords busy={refreshing} done={row.done} onAction={(action) => ifMeant(() => onAction(action))()} onMarked={ifMeant(onMarked)} place={place} quiet={row.quiet} />;
      case 'noMatch':
        return <ListWords place={place} text={row.text} title={row.title} />;
      default:
        return <ListLink back={row.kind === 'back'} onPress={ifMeant(row.kind === 'back' ? onLeft : onMarked)} place={place} text={row.text} />;
    }
  };
  return (
    <View
      onTouchStart={({ nativeEvent }) => {
        own.current = onDown(row.key, nativeEvent.touches.length === 1, own.current);
      }}
    >
      {draw()}
    </View>
  );
}

/** The names. Only the rows near the screen are drawn, so a group of 300 opens at once. */
export function PeopleList({ header, height, inset, listRef, onAction, onDown, onDragged, onLeft, onMarked, onMeant, onScrolled, onToggle, onViewport, present, reader, refreshing, rows }: PeopleListProps) {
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
        onScrollBeginDrag={onDragged}
        ref={listRef}
        renderItem={({ item }) => <TouchedRow height={height} here={item.kind === 'person' && present.has(item.entry.id)} onAction={onAction} onDown={onDown} onLeft={onLeft} onMarked={onMarked} onMeant={onMeant} onToggle={onToggle} reader={reader} refreshing={refreshing} row={item} />}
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
