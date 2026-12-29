import { space, useReducedMotion } from '@citius/ui';
import { type ComponentRef, createContext, type RefObject, use, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { LayoutChangeEvent, ScrollViewInstance, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

/** How long the page still goes with what a new line does to its length: its words, then the pill and the button beside them. */
const FOLLOW_MS = 1000;
/** A finger that lets go without a fling tells of no glide after it; one that flings does so well within this. */
const FLING_MS = 100;

type Box = RefObject<ComponentRef<typeof View> | null>;

/** Tells the page that the line of words in `box` has opened, or become another one. Does nothing outside a page that listens. */
const LineChanged = createContext<(box: Box) => void>(() => undefined);
export const LineInSight = LineChanged.Provider;

/** Has the page bring `line` into sight as it opens or changes, but not when it was there from the start. The ref is for the view it stands in. */
export function useLineInSight(line: string | null) {
  const changed = use(LineChanged);
  const box: Box = useRef(null);
  const last = useRef(line);
  // Before the phone draws the new line, so the page still knows how long it was without it.
  useLayoutEffect(() => {
    if (last.current === line) return;
    last.current = line;
    if (line) changed(box);
  }, [changed, line]);
  return box;
}

/**
 * Keeps the page's last block whole above the bar that floats over the page's end, as a line opens in it. Only for
 * someone who left the page at its end, within `slack`, the space between the last block and the bar; anywhere else
 * the page stays where they put it. A page being scrolled is left alone until it has come to rest. A line too tall for
 * the room between the bars (the largest text) is shown from its first word.
 *
 * Give `props` to the page's ScrollView, `blocksRef` to the view that holds all it scrolls, `onTopBar` the height of what
 * lies over its top, and `changed` to `LineInSight` around its blocks.
 */
export function useEndInSight(scrollY: SharedValue<number>, slack: number) {
  const ref = useRef<ScrollViewInstance>(null);
  const blocksRef: Box = useRef(null);
  const topBar = useRef(0);
  const reduced = useReducedMotion();
  const content = useRef(0);
  const view = useRef(0);
  /** Where the page was left at its end, though it has grown since (the words for being offline open above). */
  const left = useRef<number | null>(null);
  const moving = useRef(false);
  const release = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** A line opened with the page here. `late`: the page has grown, but it was being scrolled. */
  const line = useRef<{ box: Box; from: number; late: boolean; until: number } | null>(null);
  useEffect(() => () => clearTimeout(release.current), []);

  const atEnd = useCallback((offset: number) => offset + view.current >= content.current - slack, [slack]);
  const changed = useCallback((box: Box) => {
    const offset = scrollY.get();
    const there = content.current > 0 && (atEnd(offset) || (left.current !== null && offset >= left.current - slack));
    line.current = there ? { box, from: offset, late: false, until: Date.now() + FOLLOW_MS } : null;
  }, [atEnd, scrollY, slack]);
  const show = () => {
    if (!line.current || scrollY.get() < line.current.from - slack) {
      line.current = null;
      return;
    }
    const end = content.current - view.current;
    // Only ever further down.
    const go = (y: number) => {
      if (y > scrollY.get() + 1) ref.current?.scrollTo({ animated: !reduced, y });
    };
    const box = line.current.box.current;
    if (!(box && blocksRef.current)) return go(end);
    box.measureLayout(blocksRef.current, (_x, top) => go(Math.min(end, top - topBar.current - space.md)), () => go(end));
  };
  const rest = () => {
    clearTimeout(release.current);
    moving.current = false;
    if (!line.current?.late) return;
    show();
    line.current = null;
  };
  const move = () => {
    clearTimeout(release.current);
    moving.current = true;
  };

  return {
    blocksRef,
    changed,
    onTopBar: (height: number) => {
      topBar.current = height;
    },
    props: {
      onContentSizeChange: (_width: number, height: number) => {
        const grew = content.current > 0 && height > content.current;
        const offset = grew ? scrollY.get() : 0;
        if (grew && atEnd(offset)) left.current = offset;
        content.current = height;
        // Long after a line opened, the page grows for another reason, with a finger on it too.
        if (!grew || !line.current || Date.now() >= line.current.until) return;
        if (moving.current) line.current.late = true;
        else show();
      },
      onLayout: (event: LayoutChangeEvent) => {
        view.current = event.nativeEvent.layout.height;
      },
      onMomentumScrollBegin: move,
      onMomentumScrollEnd: rest,
      onScrollBeginDrag: () => {
        left.current = null;
        move();
      },
      onScrollEndDrag: () => {
        clearTimeout(release.current);
        release.current = setTimeout(rest, FLING_MS);
      },
      ref,
    },
  };
}
