import type { FlashListRef } from '@shopify/flash-list';
import { useCallback, useState } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { useAnimatedReaction, useAnimatedRef, useAnimatedStyle, useScrollOffset, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** Further down than any page. */
const NEVER = Number.MAX_SAFE_INTEGER;

/**
 * Whether a part of the scrolling page has reached `top`, so a copy of it that waits there can take
 * its place. The copy shows on the UI thread in the frame the part arrives, and never trembles as one
 * pushed along by the scroll would. `pinned` follows on the JS thread, for touches and readers.
 */
export function usePinned<T>(top: number) {
  const scroller = useAnimatedRef<ScrollViewInstance>();
  const offset = useScrollOffset(scroller);
  const start = useSharedValue(NEVER);
  const [pinned, setPinned] = useState(false);
  const attach = useCallback(
    (list: FlashListRef<T> | null) => {
      const scroll = list?.getNativeScrollRef();
      if (scroll) scroller(scroll as unknown as ScrollViewInstance);
    },
    [scroller]
  );
  /** Where the part starts in the page's content; `null` while there is none. */
  const place = useCallback((at: number | null) => start.set(at ?? NEVER), [start]);
  useAnimatedReaction(
    () => offset.get() >= start.get() - top,
    (now, was) => {
      if (now !== was) scheduleOnRN(setPinned, now);
    }
  );
  const style = useAnimatedStyle(() => ({ opacity: offset.get() >= start.get() - top ? 1 : 0 }));
  return { attach, pinned, place, style };
}
