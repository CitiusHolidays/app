import { act, fireEvent, screen } from '@testing-library/react-native';
import { useRef } from 'react';
import { AccessibilityInfo, Pressable, Text } from 'react-native';
import { createGestureController, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { renderWithTheme } from '@/test/render';

import { type ToastAction, ToastProvider, useToast } from './toast';

/** A screen that shows a toast when asked: words only, or with an action. */
function Asker({ action, onExpire }: { action?: ToastAction; onExpire?: () => void }) {
  const toast = useToast();
  const leaveNow = useRef<() => void>(() => undefined);
  return (
    <>
      <Pressable onPress={() => toast('Saved on this phone', 'saved')}>
        <Text>Save</Text>
      </Pressable>
      <Pressable
        onPress={() => {
          leaveNow.current = toast('Expense deleted', 'removed', { action, onExpire });
        }}
      >
        <Text>Delete</Text>
      </Pressable>
      <Pressable onPress={() => leaveNow.current()}>
        <Text>Go on</Text>
      </Pressable>
    </>
  );
}

const leaving = (id: number) => screen.getByTestId(`toast-${id}`, { includeHiddenElements: true }).props.pointerEvents === 'none';

async function renderAsker(action?: ToastAction, onExpire?: () => void) {
  await renderWithTheme(
    <ToastProvider>
      <Asker action={action} onExpire={onExpire} />
    </ToastProvider>
  );
}

describe('the toast', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'], now: 0 });
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
  });
  afterEach(() => jest.useRealTimers());

  it('shows for 4 s, then leaves', async () => {
    await renderAsker();
    await act(async () => fireEvent.press(screen.getByText('Save')));
    expect(screen.getByText('Saved on this phone')).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(3999));
    expect(leaving(1)).toBe(false);
    await act(async () => jest.advanceTimersByTime(1));
    expect(leaving(1)).toBe(true);
  });

  it('shows for 5 s with an action, and pressing it acts and dismisses', async () => {
    const onPress = jest.fn();
    await renderAsker({ label: 'Undo', onPress });
    await act(async () => fireEvent.press(screen.getByText('Delete')));
    await act(async () => jest.advanceTimersByTime(4500));
    expect(leaving(1)).toBe(false);
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Undo' })));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(leaving(1)).toBe(true);
  });

  it('is replaced at once by a newer toast, which gets its own full time', async () => {
    await renderAsker();
    await act(async () => fireEvent.press(screen.getByText('Save')));
    await act(async () => jest.advanceTimersByTime(3000));
    await act(async () => fireEvent.press(screen.getByText('Delete')));
    // The old one is on its way out the moment the new one shows; nothing waits in a queue.
    expect(leaving(1)).toBe(true);
    expect(leaving(2)).toBe(false);
    await act(async () => jest.advanceTimersByTime(3999));
    expect(leaving(2)).toBe(false);
    await act(async () => jest.advanceTimersByTime(1));
    expect(leaving(2)).toBe(true);
  });

  it('stops its time while a finger is on it', async () => {
    await renderAsker();
    await act(async () => fireEvent.press(screen.getByText('Save')));
    const finger = createGestureController(getByGestureTestId('toast-1-pan'));
    await act(async () => finger.begin());
    await act(async () => jest.advanceTimersByTime(10_000));
    expect(leaving(1)).toBe(false);
    await act(async () => finger.end());
    await act(async () => jest.advanceTimersByTime(3999));
    expect(leaving(1)).toBe(false);
    await act(async () => jest.advanceTimersByTime(1));
    expect(leaving(1)).toBe(true);
  });

  it('is dismissed by a swipe down past 40 pt, and stays for a short one', async () => {
    await renderAsker();
    await act(async () => fireEvent.press(screen.getByText('Save')));
    const finger = createGestureController(getByGestureTestId('toast-1-pan'));
    await act(async () => {
      finger.begin();
      finger.activate();
      finger.update({ translationY: 20 });
      finger.end({ translationY: 20, velocityY: 100 });
    });
    expect(leaving(1)).toBe(false);
    await act(async () => {
      finger.begin();
      finger.activate();
      finger.update({ translationY: 60 });
      finger.end({ translationY: 60, velocityY: 100 });
    });
    expect(leaving(1)).toBe(true);
  });

  it('is dismissed by a quick flick down, however short', async () => {
    await renderAsker();
    await act(async () => fireEvent.press(screen.getByText('Save')));
    const finger = createGestureController(getByGestureTestId('toast-1-pan'));
    await act(async () => {
      finger.begin();
      finger.activate();
      finger.update({ translationY: 12 });
      finger.end({ translationY: 12, velocityY: 1200 });
    });
    expect(leaving(1)).toBe(true);
  });

  describe('with Undo', () => {
    it('runs what it offered to undo once its 5 s are up, and only then', async () => {
      const onExpire = jest.fn();
      await renderAsker({ label: 'Undo', onPress: jest.fn() }, onExpire);
      await act(async () => fireEvent.press(screen.getByText('Delete')));
      await act(async () => jest.advanceTimersByTime(4999));
      expect(onExpire).not.toHaveBeenCalled();
      await act(async () => jest.advanceTimersByTime(1));
      expect(onExpire).toHaveBeenCalledTimes(1);
      await act(async () => jest.advanceTimersByTime(10_000));
      expect(onExpire).toHaveBeenCalledTimes(1);
    });

    it('never runs it when Undo is pressed', async () => {
      const onExpire = jest.fn();
      await renderAsker({ label: 'Undo', onPress: jest.fn() }, onExpire);
      await act(async () => fireEvent.press(screen.getByText('Delete')));
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Undo' })));
      await act(async () => jest.advanceTimersByTime(10_000));
      expect(onExpire).not.toHaveBeenCalled();
    });

    it('runs it at once when a newer toast replaces it, or a swipe dismisses it', async () => {
      const onExpire = jest.fn();
      await renderAsker({ label: 'Undo', onPress: jest.fn() }, onExpire);
      await act(async () => fireEvent.press(screen.getByText('Delete')));
      await act(async () => fireEvent.press(screen.getByText('Save')));
      expect(onExpire).toHaveBeenCalledTimes(1);

      await act(async () => fireEvent.press(screen.getByText('Delete')));
      const finger = createGestureController(getByGestureTestId('toast-3-pan'));
      await act(async () => {
        finger.begin();
        finger.activate();
        finger.update({ translationY: 60 });
        finger.end({ translationY: 60, velocityY: 100 });
      });
      expect(onExpire).toHaveBeenCalledTimes(2);
    });

    it('runs it at once when the screen sends the toast off itself, and only once', async () => {
      const onExpire = jest.fn();
      await renderAsker({ label: 'Undo', onPress: jest.fn() }, onExpire);
      await act(async () => fireEvent.press(screen.getByText('Delete')));
      await act(async () => fireEvent.press(screen.getByText('Go on')));
      expect(onExpire).toHaveBeenCalledTimes(1);
      expect(leaving(1)).toBe(true);
      await act(async () => fireEvent.press(screen.getByText('Go on')));
      await act(async () => jest.advanceTimersByTime(10_000));
      expect(onExpire).toHaveBeenCalledTimes(1);
    });
  });
});
