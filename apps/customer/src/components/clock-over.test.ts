import { renderHook } from '@testing-library/react-native';

import { underClock, useUnderClock } from './clock-over';

const mockEffects: (() => () => void)[] = [];
jest.mock('expo-router', () => ({ useFocusEffect: (effect: () => () => void) => void mockEffects.push(effect) }));

it('keeps what the page in front said, when the page it opened over is told only then that it has gone back', async () => {
  await renderHook(() => useUnderClock('photo'));
  await renderHook(() => useUnderClock('photo'));
  const [below, above] = mockEffects as [() => () => void, () => () => void];
  const leaveBelow = below();
  const leaveAbove = above();
  leaveBelow();
  expect(underClock()).toBe('photo');
  // Back again: the one below is in front before the other has left.
  const leaveAgain = below();
  leaveAbove();
  expect(underClock()).toBe('photo');
  leaveAgain();
  expect(underClock()).toBe('paper');
});
