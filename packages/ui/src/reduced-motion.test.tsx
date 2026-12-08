import { act, render, renderHook } from '@testing-library/react-native';
import { AccessibilityInfo, Text } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { useHeldEntrance } from './entrances';
import { ThemeProvider } from './primitives';
import { staffThemes } from './tokens';

const config = Reanimated.ReducedMotionConfig as unknown as jest.Mock;

/** The phone turning Reduce Motion on or off while the app is open, as React Native reports it. */
async function phoneSets(reduced: boolean) {
  const listeners = (AccessibilityInfo.addEventListener as jest.Mock).mock.calls.filter(([event]) => event === 'reduceMotionChanged');
  expect(listeners.length).toBeGreaterThan(0);
  await act(async () => {
    for (const [, listener] of listeners) (listener as (on: boolean) => void)(reduced);
  });
}

/** What Reanimated was last told to do about `ReduceMotion.System`, or null when nothing overrides the start-up answer. */
const lastOverride = () => {
  const calls = config.mock.calls;
  return calls.length ? (calls[calls.length - 1]?.[0] as { mode: string }).mode : null;
};

describe('reduced motion follows the phone setting while the app is open', () => {
  afterAll(() => phoneSets(false));

  it('an entrance drops its travel once Reduce Motion is turned on, with no relaunch', async () => {
    const { rerender, result } = await renderHook(() => useHeldEntrance(true, { rise: 12 }));
    expect(result.current).toEqual(expect.objectContaining({ transform: expect.any(Array) }));

    await phoneSets(true);
    await rerender({});
    expect(result.current).toEqual({ opacity: 1 });

    await phoneSets(false);
    await rerender({});
    expect(result.current).toEqual(expect.objectContaining({ transform: expect.any(Array) }));
  });

  it('the app theme hands the new setting to Reanimated, so animations on the system setting follow it too', async () => {
    config.mockClear();
    const view = await render(
      <ThemeProvider theme={staffThemes.light}>
        <ThemeProvider theme={staffThemes.dark}>
          <Text>App</Text>
        </ThemeProvider>
      </ThemeProvider>,
    );
    // Nothing to override while the setting is what Reanimated read at start-up.
    expect(lastOverride()).toBeNull();

    await phoneSets(true);
    expect(lastOverride()).toBe('always');
    // One override for the whole app, from the outermost theme only.
    expect(config.mock.calls.every(([props]) => (props as { mode: string }).mode === 'always')).toBe(true);
    expect(view.toJSON()).toBeTruthy();

    config.mockClear();
    await phoneSets(false);
    // Back to the start-up answer: the override goes, and Reanimated's own value is restored.
    expect(config).not.toHaveBeenCalled();
  });
});
