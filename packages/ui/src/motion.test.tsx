import { act, render, renderHook, screen } from '@testing-library/react-native';

import * as Haptics from 'expo-haptics';
import { StyleSheet } from 'react-native';

import { useHeldEntrance, usePop, useSurfaceIn } from './entrances';
import { SwapText } from './motion-views';
import { ThemeProvider } from './primitives';
import { useShake } from './shake';
import { useShowAfter } from './show-after';
import { DelayedSpinner } from './states';
import { motion, staffTheme, staggerDelay } from './tokens';

describe('staggerDelay', () => {
  it('spaces the first five items unevenly and lands the group under 300 ms', () => {
    expect([0, 1, 2, 3, 4].map(staggerDelay)).toEqual([0, 40, 70, 95, 115]);
    expect(Math.max(...motion.stagger)).toBeLessThan(300);
  });

  it('leaves items past the fifth still: they are there from the first frame', () => {
    expect(staggerDelay(5)).toBeNull();
    expect(staggerDelay(12)).toBeNull();
  });
});

describe('useShowAfter', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('shows nothing for a wait shorter than 300 ms', async () => {
    const { rerender, result } = await renderHook(({ waiting }: { waiting: boolean }) => useShowAfter(waiting), { initialProps: { waiting: true } });
    expect(result.current).toBe(false);
    await act(() => jest.advanceTimersByTime(motion.showAfter - 1));
    expect(result.current).toBe(false);
    await rerender({ waiting: false });
    await act(() => jest.advanceTimersByTime(motion.showAfter));
    expect(result.current).toBe(false);
  });

  it('shows a longer wait from 300 ms until it ends', async () => {
    const { rerender, result } = await renderHook(({ waiting }: { waiting: boolean }) => useShowAfter(waiting), { initialProps: { waiting: true } });
    await act(() => jest.advanceTimersByTime(motion.showAfter));
    expect(result.current).toBe(true);
    await rerender({ waiting: false });
    expect(result.current).toBe(false);
  });

  it('starts the next wait hidden again', async () => {
    const { rerender, result } = await renderHook(({ waiting }: { waiting: boolean }) => useShowAfter(waiting), { initialProps: { waiting: true } });
    await act(() => jest.advanceTimersByTime(motion.showAfter));
    await rerender({ waiting: false });
    await rerender({ waiting: true });
    expect(result.current).toBe(false);
    await act(() => jest.advanceTimersByTime(motion.showAfter));
    expect(result.current).toBe(true);
  });

  it('takes its own delay', async () => {
    const { result } = await renderHook(() => useShowAfter(true, 1000));
    await act(() => jest.advanceTimersByTime(999));
    expect(result.current).toBe(false);
    await act(() => jest.advanceTimersByTime(1));
    expect(result.current).toBe(true);
  });
});

describe('DelayedSpinner', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('renders nothing for 300 ms, then the spinner', async () => {
    await render(<DelayedSpinner color="#000" />);
    expect(screen.queryByTestId('delayed-spinner')).toBeNull();
    await act(() => jest.advanceTimersByTime(motion.showAfter));
    expect(screen.getByTestId('delayed-spinner')).toBeOnTheScreen();
  });
});

describe('SwapText', () => {
  it('puts `style` on its box and `textStyle` on its words', async () => {
    await render(
      <ThemeProvider theme={staffTheme}>
        <SwapText style={{ flexShrink: 1 }} textStyle={{ lineHeight: 19 }} variant="secondary">
          Bus 07:30
        </SwapText>
      </ThemeProvider>,
    );
    const words = screen.getByText('Bus 07:30');
    expect(StyleSheet.flatten(words.props.style)).toMatchObject({ fontSize: 15, lineHeight: 19 });
    expect(StyleSheet.flatten(words.props.style).flexShrink).toBeUndefined();
    expect(StyleSheet.flatten(words.parent?.props.style)).toMatchObject({ flexShrink: 1 });
  });
});

describe('usePop', () => {
  afterEach(() => jest.restoreAllMocks());

  // The test's shared values hold their start, so the style is the pop's first frame.
  it('pops from 85% without turning', async () => {
    const { result } = await renderHook(() => usePop());
    expect(result.current).toMatchObject({ opacity: 0, transform: [{ scale: motion.scale.popFrom }] });
    expect(JSON.stringify(result.current)).not.toContain('rotate');
  });

  it('turns only when a caller asks, settling upright', async () => {
    const { result } = await renderHook(() => usePop(0, motion.emphasis, -14));
    expect(result.current).toMatchObject({ transform: [{ scale: motion.scale.popFrom }, { rotate: '-14deg' }] });
  });

  it('under reduced motion, fades over 150 ms even though the system setting skips animations (N1)', async () => {
    const reanimated = jest.requireMock<{ useReducedMotion: () => boolean; withTiming: jest.Mock }>('react-native-reanimated');
    jest.spyOn(reanimated, 'useReducedMotion').mockReturnValue(true);
    reanimated.withTiming.mockClear();
    const { result } = await renderHook(() => usePop(120));
    expect(reanimated.withTiming).toHaveBeenCalledWith(1, expect.objectContaining({ duration: motion.quick, reduceMotion: 'never' }));
    expect(result.current).not.toHaveProperty('transform');
  });
});

describe('useHeldEntrance', () => {
  const reanimated = jest.requireMock<{ useReducedMotion: () => boolean; withTiming: jest.Mock }>('react-native-reanimated');
  afterEach(() => jest.restoreAllMocks());

  it('starts nothing until it is cued, then fades in from its first frame', async () => {
    reanimated.withTiming.mockClear();
    const { rerender, result } = await renderHook(({ go }: { go: boolean }) => useHeldEntrance(go, { rise: 12 }), { initialProps: { go: false } });
    expect(result.current).toMatchObject({ opacity: 0, transform: [{ translateY: 12 }, { scale: 1 }] });
    expect(reanimated.withTiming).not.toHaveBeenCalled();
    await rerender({ go: true });
    expect(reanimated.withTiming).toHaveBeenCalledWith(1, expect.objectContaining({ duration: motion.fast }));
  });

  it('under reduced motion, fades over 150 ms even though the system setting skips animations (R-1)', async () => {
    jest.spyOn(reanimated, 'useReducedMotion').mockReturnValue(true);
    reanimated.withTiming.mockClear();
    const { result } = await renderHook(() => useHeldEntrance(true, { rise: 12 }));
    expect(reanimated.withTiming).toHaveBeenCalledWith(1, expect.objectContaining({ duration: motion.quick, reduceMotion: 'never' }));
    // No travel: opacity is all it animates.
    expect(result.current).not.toHaveProperty('transform');
  });
});

describe('useSurfaceIn', () => {
  it('arrives with the first five of a group and leaves the rest in place from the first frame', async () => {
    const { result: first } = await renderHook(() => useSurfaceIn(0));
    const { result: sixth } = await renderHook(() => useSurfaceIn(5));
    expect(first.current).toBeDefined();
    expect(sixth.current).toBeUndefined();
  });
});

describe('useShake', () => {
  it('plays the error haptic as it shakes, and rests at 0 with no offset left over', async () => {
    const { result } = await renderHook(() => useShake());
    expect(result.current.style).toEqual({ transform: [{ translateX: 0 }] });
    await act(() => result.current.shake());
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Error);
    expect(motion.shake.legs).toEqual([8, -6, 4, 0]);
    expect(motion.shake.legs.length * motion.shake.legMs).toBe(240);
  });
});
