import { act, fireEvent, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Pressable, Text } from 'react-native';
import { createGestureController, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { renderWithTheme } from '@/test/render';

import { type ToastAction, ToastProvider, useToast } from './toast';

/** A screen that shows a toast when asked: words only, or with an action. */
function Asker({ action }: { action?: ToastAction }) {
  const toast = useToast();
  return (
    <>
      <Pressable onPress={() => toast('Saved on this phone', 'saved')}>
        <Text>Save</Text>
      </Pressable>
      <Pressable onPress={() => toast('Expense deleted', 'done', { action })}>
        <Text>Delete</Text>
      </Pressable>
    </>
  );
}

const leaving = (id: number) => screen.getByTestId(`toast-${id}`, { includeHiddenElements: true }).props.pointerEvents === 'none';

async function renderAsker(action?: ToastAction) {
  await renderWithTheme(
    <ToastProvider>
      <Asker action={action} />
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
});
