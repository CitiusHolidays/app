import { motion } from '@citius/ui';
import { act, renderHook } from '@testing-library/react-native';

import { useFirstViewport } from './first-viewport';

describe('the first-viewport stagger (CH7, dev flag)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('is on only from the render the first trips arrive in, then off for good', async () => {
    const { rerender, result } = await renderHook(({ hasTrips }: { hasTrips: boolean }) => useFirstViewport(true, hasTrips), {
      initialProps: { hasTrips: false },
    });
    expect(result.current).toBe(false);
    await rerender({ hasTrips: true });
    expect(result.current).toBe(true);
    await act(() => jest.advanceTimersByTime(motion.fast));
    expect(result.current).toBe(false);
    // A refresh (the trips going and coming back) never runs it again.
    await rerender({ hasTrips: false });
    await rerender({ hasTrips: true });
    expect(result.current).toBe(false);
  });

  it('never runs with the flag off', async () => {
    const { result } = await renderHook(() => useFirstViewport(false, true));
    expect(result.current).toBe(false);
  });
});
