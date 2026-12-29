import type { FlashListRef } from '@shopify/flash-list';
import { act, renderHook } from '@testing-library/react-native';

import { usePinned } from './use-pinned';

let mockOffset = 0;
const mockReactions = new Set<() => void>();
jest.mock('react-native-reanimated', () => ({
  useAnimatedReaction: (read: () => boolean, react: (now: boolean, was: boolean | null) => void) => {
    const { useEffect } = jest.requireActual('react');
    useEffect(() => {
      let was: boolean | null = null;
      const run = () => {
        const now = read();
        react(now, was);
        was = now;
      };
      mockReactions.add(run);
      return () => void mockReactions.delete(run);
    });
  },
  useAnimatedRef: () => {
    const { useState } = jest.requireActual('react');
    return useState(() => jest.fn())[0];
  },
  useAnimatedStyle: (style: () => object) => style(),
  useScrollOffset: () => ({ get: () => mockOffset }),
  useSharedValue: (initial: number) => {
    const { useState } = jest.requireActual('react');
    return useState(() => {
      let value = initial;
      return { get: () => value, set: (next: number) => (value = next) };
    })[0];
  },
}));

const scrollTo = (offset: number) =>
  act(async () => {
    mockOffset = offset;
    mockReactions.forEach((run) => run());
  });

it('pins the part when it reaches the top, lets go on the way back, and never without one', async () => {
  const list = { getNativeScrollRef: () => ({}) } as unknown as FlashListRef<string>;
  const { result } = await renderHook(() => usePinned<string>(70));
  await act(async () => result.current.attach(list));
  await scrollTo(5000);
  expect(result.current.pinned).toBe(false);

  await act(async () => result.current.place(704));
  await scrollTo(633);
  expect(result.current.pinned).toBe(false);
  await scrollTo(634);
  expect(result.current.pinned).toBe(true);
  await scrollTo(-62);
  expect(result.current.pinned).toBe(false);

  await act(async () => result.current.place(null));
  await scrollTo(5000);
  expect(result.current.pinned).toBe(false);
});
