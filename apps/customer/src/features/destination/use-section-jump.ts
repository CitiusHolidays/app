import { useReducedMotion } from '@citius/ui';
import { type ComponentRef, type RefObject, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, type LayoutChangeEvent, type ScrollView, type View } from 'react-native';
import { useAnimatedReaction, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** Room between the bars at the top and the section a chip jumps to. */
const JUMP_GAP = 10;
/** How far below those bars a section's top may be and still be the one being read. */
const READING = 74;

/** The page's whole height and how much of it the screen shows. */
export interface PageSize {
  content: number;
  view: number;
}

/**
 * How far down the screen a section's top may be and still be the one being read: near the bars, until
 * only sections are left whose tops can never come that high. From there the line goes down with the
 * rest of the scroll and is at the foot of the screen as the page ends, so each of them has its turn
 * and only one that is in view is ever chosen. A page that does not scroll has no end to reach.
 */
function readingLine(y: number, tops: readonly (number | null)[], bars: number, { content, view }: PageSize) {
  'worklet';
  const line = bars + READING;
  const end = content - view;
  if (end <= 0 || view <= line) return line;
  let last = 0;
  let stranded = false;
  for (const top of tops) {
    if (top === null) continue;
    if (top - line < end) last = Math.max(last, top - line);
    else stranded = true;
  }
  // The last section that does come up is read until it stands right under the bars, or half of what is left.
  const from = Math.max(Math.min(last + READING, (last + end) / 2), end - (view - line));
  if (!stranded || y <= from) return line;
  return line + (view - line) * Math.min(1, (y - from) / (end - from));
}

/** The section being read with the page at `y`: the last whose top has come up to the reading line; null above the first. */
export function sectionAt(y: number, tops: readonly (number | null)[], bars: number, page: PageSize): number | null {
  'worklet';
  const line = readingLine(y, tops, bars, page);
  let at: number | null = null;
  for (let index = 0; index < tops.length; index += 1) {
    const top = tops[index];
    if (top !== undefined && top !== null && top - y < line) at = index;
  }
  return at;
}

/**
 * The page's scroll with its sections: which one is being read, and the jump a chip makes. A tapped
 * chip stays lit until the reader moves the page, as the last sections cannot reach the top; a pull that
 * moves nothing, at the page's end, leaves it lit. `bars`
 * is what covers the top of the page once it has scrolled, `sheetTop` the scroll at which the sheet
 * meets it. `keys` name the sections on the page, in order: a live update can add or remove some while
 * it is open, so a place is kept by its section's key, never by its number.
 */
export function useSectionJump(scroll: RefObject<ComponentRef<typeof ScrollView> | null>, { bars, keys, sheetTop }: { bars: number; keys: readonly string[]; sheetTop: number }) {
  const reduced = useReducedMotion();
  const scrollY = useSharedValue(0);
  const tops = useSharedValue<(number | null)[]>([]);
  const page = useSharedValue<PageSize>({ content: 0, view: 0 });
  // The same on this side, as reading a shared value here would wait for the UI thread.
  const placed = useRef(new Map<string, number>());
  const measured = useRef<PageSize>({ content: 0, view: 0 });
  const under = useSharedValue(false);
  const dragging = useSharedValue(false);
  const [onSheet, setOnSheet] = useState(false);
  const [reading, setReading] = useState<number | null>(null);
  const [tapped, setTapped] = useState<string | null>(null);
  const headings = useRef(new Map<string, ComponentRef<typeof View>>());

  const onScroll = useAnimatedScrollHandler(
    {
      onBeginDrag: () => {
        dragging.set(true);
      },
      onEndDrag: () => {
        dragging.set(false);
      },
      onScroll: (event) => {
        const y = event.contentOffset.y;
        if (dragging.get() && y !== scrollY.get()) {
          dragging.set(false);
          scheduleOnRN(setTapped, null);
        }
        scrollY.set(y);
        const next = y >= sheetTop;
        if (next !== under.get()) {
          under.set(next);
          scheduleOnRN(setOnSheet, next);
        }
      },
    },
    [sheetTop]
  );
  // The scroll, the sections' places and the page's height all decide what is being read.
  useAnimatedReaction(
    () => sectionAt(scrollY.get(), tops.get(), bars, page.get()),
    (now, was) => {
      if (now !== was) scheduleOnRN(setReading, now);
    },
    [bars]
  );
  useEffect(() => {
    tops.set(keys.map((key) => placed.current.get(key) ?? null));
  }, [keys, tops]);

  const sized = (size: Partial<PageSize>) => {
    measured.current = { ...measured.current, ...size };
    page.set(measured.current);
  };
  const onContentSizeChange = (_width: number, content: number) => sized({ content });
  const onLayout = (event: LayoutChangeEvent) => sized({ view: event.nativeEvent.layout.height });
  const place = (index: number, top: number) => {
    placed.current.set(keys[index]!, top);
    tops.set(keys.map((key) => placed.current.get(key) ?? null));
  };
  const jump = (index: number) => {
    const key = keys[index]!;
    const top = placed.current.get(key);
    if (top === undefined) return;
    setTapped(key);
    scroll.current?.scrollTo({ animated: !reduced, y: Math.max(0, top - bars - JUMP_GAP) });
    // A screen reader goes where the page went.
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      const heading = headings.current.get(key);
      if (on && heading) AccessibilityInfo.sendAccessibilityEvent(heading, 'focus');
    });
  };
  const heading = (index: number) => (view: ComponentRef<typeof View> | null) => {
    if (view) headings.current.set(keys[index]!, view);
    else headings.current.delete(keys[index]!);
  };
  const chosen = tapped === null ? -1 : keys.indexOf(tapped);
  const lit = chosen >= 0 ? chosen : reading !== null && reading < keys.length ? reading : null;
  return { heading, jump, lit, onContentSizeChange, onLayout, onScroll, onSheet, place, scrollY };
}
