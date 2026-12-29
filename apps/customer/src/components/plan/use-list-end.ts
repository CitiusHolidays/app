import { useCallback, useRef } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** A list ends on a fraction of a point. */
const NEAR = 1;

/**
 * A list's scroll, on the UI thread, and whether it is at its end. `onEnd` hears when that changes: `back` when the list
 * was moved up from there. A list whose own height changes, or what is in it, has not been moved, and stays at its end.
 */
export function useListEnd(onEnd: (end: boolean, back: boolean) => void) {
  const scrollY = useSharedValue(0);
  const end = useSharedValue(false);
  /** Where it was last seen at the end. */
  const restedAt = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler(
    ({ contentOffset: { y }, contentSize, layoutMeasurement }) => {
      scrollY.set(y);
      const was = end.get();
      const most = contentSize.height - layoutMeasurement.height;
      // Pulled, a list too short to scroll moves too.
      const now = most <= NEAR ? was : y >= most - NEAR || (was && Math.abs(y - restedAt.get()) <= NEAR);
      const back = y < restedAt.get();
      if (now) restedAt.set(y);
      if (now === was) return;
      end.set(now);
      scheduleOnRN(onEnd, now, back);
    },
    [onEnd],
  );
  // One too short to scroll says nothing of a scroll.
  const sizes = useRef({ content: 0, list: 0 });
  const look = useCallback(() => {
    const { content, list } = sizes.current;
    if (!content || !list || end.get() || content > list + NEAR) return;
    end.set(true);
    restedAt.set(0);
    onEnd(true, false);
  }, [end, onEnd, restedAt]);
  const onContentSizeChange = useCallback(
    (_width: number, height: number) => {
      sizes.current.content = height;
      look();
    },
    [look],
  );
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      sizes.current.list = event.nativeEvent.layout.height;
      look();
    },
    [look],
  );
  return { onContentSizeChange, onLayout, onScroll, scrollY };
}
