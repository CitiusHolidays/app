import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import { LINGER_MS, useLingering } from './use-lingering';

function Probe() {
  const { hold, held } = useLingering();
  return (
    <Pressable accessibilityRole="button" onPress={() => hold('t1')}>
      <Text>{held.has('t1') ? 'held' : 'free'}</Text>
    </Pressable>
  );
}

/** Two rows held a moment apart; `onLastLeave` records which rows were still held when it ran. */
function TwoRows({ seen }: { seen: string[][] }) {
  const { hold, held } = useLingering({ onLastLeave: () => seen.push([...held]) });
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="a" onPress={() => hold('a')} />
      <Pressable accessibilityRole="button" accessibilityLabel="b" onPress={() => hold('b')} />
      <Text>{[...held].join(',') || 'none'}</Text>
    </>
  );
}

describe('useLingering', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('keeps a just-changed row for a moment, then lets it go', async () => {
    await render(<Probe />);
    await act(async () => fireEvent.press(screen.getByRole('button')));
    expect(screen.getByText('held')).toBeOnTheScreen();
    await act(async () => {
      jest.advanceTimersByTime(LINGER_MS - 1);
    });
    expect(screen.getByText('held')).toBeOnTheScreen();
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.getByText('free')).toBeOnTheScreen();
  });

  it('restarts the wait when the same row is changed again', async () => {
    await render(<Probe />);
    await act(async () => fireEvent.press(screen.getByRole('button')));
    await act(async () => {
      jest.advanceTimersByTime(LINGER_MS - 100);
    });
    await act(async () => fireEvent.press(screen.getByRole('button')));
    await act(async () => {
      jest.advanceTimersByTime(LINGER_MS - 100);
    });
    expect(screen.getByText('held')).toBeOnTheScreen();
  });

  it('runs onLastLeave once, just before the last held row leaves and while it is still drawn', async () => {
    const seen: string[][] = [];
    await render(<TwoRows seen={seen} />);
    await act(async () => fireEvent.press(screen.getByLabelText('a')));
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    await act(async () => fireEvent.press(screen.getByLabelText('b')));
    // The first row leaves on its own: another is still held, so nothing runs.
    await act(async () => {
      jest.advanceTimersByTime(LINGER_MS - 200);
    });
    expect(screen.getByText('b')).toBeOnTheScreen();
    expect(seen).toEqual([]);
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    expect(seen).toEqual([['b']]);
    expect(screen.getByText('none')).toBeOnTheScreen();
  });
});
