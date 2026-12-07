import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Profiler } from 'react';
import { createGestureController, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { Button, PressableScale, StatusPill, Text, ThemeProvider } from './primitives';
import { staffTheme } from './tokens';

type Shared = { get: () => number };
const reanimated = jest.requireMock<{ useSharedValue: (initial: number) => Shared }>('react-native-reanimated');

/** Records every shared value the components under test create, in creation order. */
function watchSharedValues() {
  const made: Shared[] = [];
  const original = reanimated.useSharedValue;
  jest.spyOn(reanimated, 'useSharedValue').mockImplementation((initial: number) => {
    const value = original(initial);
    if (!made.includes(value)) made.push(value);
    return value;
  });
  return made;
}

/** PressableScale makes its press value first. */
function first(made: Shared[]): Shared {
  const value = made[0];
  if (!value) throw new Error('PressableScale made no shared value');
  return value;
}

const themed = async (node: React.ReactElement) => render(<ThemeProvider theme={staffTheme}>{node}</ThemeProvider>);

describe('ui primitives', () => {
  it('exposes a labelled button and treats busy as disabled', async () => {
    const onPress = jest.fn();
    await themed(<Button busy label="Save expense" onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Save expense' });
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('presses an enabled button', async () => {
    const onPress = jest.fn();
    await themed(<Button label="Sign in" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('gives status words, not only colour', async () => {
    await themed(<StatusPill kind="attention" label="No response" />);
    expect(screen.getByLabelText('No response')).toBeOnTheScreen();
  });

  it('caps only the answer figure for Dynamic Type', async () => {
    await themed(
      <>
        <Text variant="answer">12 of 14 here</Text>
        <Text>Body</Text>
      </>
    );
    expect(screen.getByText('12 of 14 here').props.maxFontSizeMultiplier).toBe(1.5);
    expect(screen.getByText('Body').props.maxFontSizeMultiplier).toBeUndefined();
  });

  describe('press feedback on the UI thread', () => {
    afterEach(() => jest.restoreAllMocks());

    /** A parent screen with a render counter (a Profiler commit counts any render under it). */
    const renderCounted = async (onPress: () => void) => {
      const commits = { count: 0 };
      await themed(
        <Profiler id="parent" onRender={() => (commits.count += 1)}>
          <PressableScale accessibilityLabel="Open trip" accessibilityRole="button" onPress={onPress} testID="trip">
            <Text>Open trip</Text>
          </PressableScale>
        </Profiler>
      );
      return commits;
    };

    it('sets the press value when the finger lands, with no React render', async () => {
      const made = watchSharedValues();
      const onPress = jest.fn();
      const commits = await renderCounted(onPress);
      const pressed = first(made);
      const before = commits.count;
      expect(pressed.get()).toBe(0);

      await act(async () => createGestureController('trip-press').begin());

      expect(pressed.get()).toBe(1);
      expect(commits.count).toBe(before);
      // The look is not the press: only the Pressable's own release calls onPress.
      expect(onPress).not.toHaveBeenCalled();
    });

    it('lets the look go when the finger lifts, still with no React render', async () => {
      const made = watchSharedValues();
      const commits = await renderCounted(jest.fn());
      const pressed = first(made);
      const before = commits.count;

      const finger = createGestureController('trip-press');
      await act(async () => finger.begin());
      expect(pressed.get()).toBe(1);
      await act(async () => finger.end());

      expect(pressed.get()).toBe(0);
      expect(commits.count).toBe(before);
    });

    it('lets the look go and presses nothing when the finger moves off to scroll', async () => {
      const made = watchSharedValues();
      const onPress = jest.fn();
      await renderCounted(onPress);
      const pressed = first(made);

      // Past one touch slop the gesture fails, as it does when a list starts to scroll.
      const finger = createGestureController('trip-press');
      await act(async () => finger.begin());
      await act(async () => finger.fail());

      expect(pressed.get()).toBe(0);
      expect(onPress).not.toHaveBeenCalled();
    });

    it('keeps onPress, the role and the label on the pressable', async () => {
      const onPress = jest.fn();
      await renderCounted(onPress);
      const trip = screen.getByRole('button', { name: 'Open trip' });
      expect(trip.props.testID).toBe('trip');
      await fireEvent.press(trip);
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('takes no touches while disabled', async () => {
      const onPress = jest.fn();
      await themed(<Button disabled label="Send" onPress={onPress} testID="send" />);
      expect(getByGestureTestId('send-press').config.enabled).toBe(false);
      await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
      expect(onPress).not.toHaveBeenCalled();
    });
  });
});
