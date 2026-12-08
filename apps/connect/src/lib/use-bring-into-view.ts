import { motion } from '@citius/ui';
import { useCallback, useRef } from 'react';
import type { HostInstance } from 'react-native';
import { KeyboardController } from 'react-native-keyboard-controller';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SCREEN_GAP, type ScreenScroll } from '@/components/kit';

/**
 * Brings a block of a `Screen` into view before something plays on it (a refused field's shake),
 * so it is seen and not only felt. Put `scrollRef` on the `Screen`. `bringIntoView(block, then)`
 * measures the block against what is on screen: under the top bar and the status bar, above the
 * keyboard. A block fully in view stays put and `then(0)` runs at once. Otherwise the screen
 * scrolls the block to the top, a screen gap under the top bar so the block above it still peeks,
 * and `then` gets how long that scroll runs (`motion.scrollInto`) so what waits on it starts once
 * the block is there. Reduced motion: the scroll jumps and `then(0)` runs at once.
 */
export function useBringIntoView() {
  const scrollRef = useRef<ScreenScroll>(null);
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const bringIntoView = useCallback(
    (block: HostInstance | null, then: (wait: number) => void) => {
      const scroll = scrollRef.current;
      const content = scroll?.getInnerViewRef();
      if (!scroll || !content || !block) {
        then(0);
        return;
      }
      scroll.measureInWindow((_scrollX, scrollTop, _scrollWidth, scrollHeight) => {
        block.measureInWindow((_x, y, _width, height) => {
          // The scroll view starts under an opaque header; a status bar drawn over it is allowed for too.
          const top = Math.max(scrollTop, insets.top) + SCREEN_GAP;
          const keyboard = KeyboardController.isVisible() ? KeyboardController.state().height : 0;
          const bottom = scrollTop + scrollHeight - keyboard;
          if (y >= top && y + height <= bottom) {
            then(0);
            return;
          }
          block.measureLayout(
            content,
            (_contentX, contentY) => {
              scroll.scrollTo({ animated: !reduced, y: Math.max(0, contentY - (top - scrollTop)) });
              then(reduced ? 0 : motion.scrollInto);
            },
            () => then(0)
          );
        });
      });
    },
    [insets.top, reduced]
  );
  return { bringIntoView, scrollRef };
}
