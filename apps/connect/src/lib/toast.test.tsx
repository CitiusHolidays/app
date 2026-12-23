import { act, fireEvent, screen } from '@testing-library/react-native';
import { useRef } from 'react';
import { AccessibilityInfo, Dimensions, Pressable, type StyleProp, StyleSheet, Text, type ViewStyle } from 'react-native';
import { createGestureController, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { useKeyboardContext } from 'react-native-keyboard-controller';

import { renderWithTheme } from '@/test/render';

import { type ToastAction, ToastProvider, useToast, useToastRoom } from './toast';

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

/** The keyboard as the keyboard controller reports it on iOS: its height, negative, frame by frame. */
function keyboardOpen(height: number) {
  // The library's jest mock hands every caller the same context; its height is what the toast reads.
  const context = jest.mocked(useKeyboardContext).getMockImplementation()?.();
  if (!context) throw new Error('the keyboard controller mock is missing');
  jest.spyOn(context.reanimated.height, 'get').mockReturnValue(-height);
}

/** What the test walks: a drawn element, its style, and the element holding it. */
interface Drawn {
  parent: Drawn | null;
  props: { style?: StyleProp<ViewStyle> };
}

/**
 * Points from the bottom of the screen to the foot of toast `id` as it is drawn now: the `bottom`
 * of the layer that holds it, plus any lift on the way up to it.
 */
function toastFoot(id: number) {
  let lift = 0;
  for (let node: Drawn | null = screen.getByTestId(`toast-${id}`).parent; node; node = node.parent) {
    const style = StyleSheet.flatten(node.props.style);
    for (const step of (style?.transform ?? []) as Record<string, unknown>[]) {
      if (typeof step.translateY === 'number') lift -= step.translateY;
    }
    if (typeof style?.bottom === 'number') return style.bottom + lift;
  }
  throw new Error('the toast has no layer');
}

const leaving = (id: number) => screen.getByTestId(`toast-${id}`, { includeHiddenElements: true }).props.pointerEvents === 'none';

/** What a scrolling screen keeps below its content for the toast. */
function Room() {
  return <Text>{`room:${useToastRoom()}`}</Text>;
}

async function renderAsker(action?: ToastAction, onExpire?: () => void) {
  await renderWithTheme(
    <ToastProvider>
      <Asker action={action} onExpire={onExpire} />
      <Room />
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

  it('puts its action under the words at large text, so they keep the width and no word breaks', async () => {
    const window = Dimensions.get('window');
    const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale, width: 390 }, window: { ...window, fontScale, width: 390 } }));
    /** Whether the button is held by the same view as the words, rather than beside it. */
    const under = () => {
      const words = screen.getByText('Expense deleted').parent!;
      return words.queryAll((node) => node.props.accessibilityLabel === 'Undo').length > 0;
    };
    await textSize(1);
    await renderAsker({ label: 'Undo', onPress: jest.fn() });
    await fireEvent.press(screen.getByText('Delete'));
    expect(under()).toBe(false);
    await textSize(2);
    expect(under()).toBe(true);
    await act(async () => Dimensions.set({ screen: window, window }));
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

  it('asks scrolling screens for room to scroll clear of it while it shows, and none after', async () => {
    await renderAsker({ label: 'Undo', onPress: jest.fn() });
    expect(screen.getByText('room:0')).toBeOnTheScreen();
    await act(async () => fireEvent.press(screen.getByText('Delete')));
    await act(async () => fireEvent(screen.getByTestId('toast-1'), 'layout', { nativeEvent: { layout: { height: 90 } } }));
    // From the bottom of the screen up past the toast's top, with a 12 pt gap.
    expect(screen.getByText(`room:${toastFoot(1) + 90 + 12}`)).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTime(5000));
    expect(screen.getByText('room:0')).toBeOnTheScreen();
  });

  describe('with the keyboard open', () => {
    afterEach(() => keyboardOpen(0));

    it('sits clear of the keyboard, so its Undo can be reached', async () => {
      keyboardOpen(336);
      const onPress = jest.fn();
      await renderAsker({ label: 'Undo', onPress });
      await act(async () => fireEvent.press(screen.getByText('Delete')));
      expect(toastFoot(1)).toBeGreaterThanOrEqual(336);
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Undo' })));
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('keeps its usual place when the keyboard is lower than it already sits', async () => {
      keyboardOpen(0);
      await renderAsker();
      await act(async () => fireEvent.press(screen.getByText('Save')));
      const resting = toastFoot(1);
      keyboardOpen(40);
      await act(async () => fireEvent.press(screen.getByText('Save')));
      expect(toastFoot(2)).toBe(resting);
    });
  });

  describe('with Undo', () => {
    it('runs what it offered to undo once its 5 s are up and its exit has played, and only then', async () => {
      const onExpire = jest.fn();
      await renderAsker({ label: 'Undo', onPress: jest.fn() }, onExpire);
      await act(async () => fireEvent.press(screen.getByText('Delete')));
      await act(async () => jest.advanceTimersByTime(4999));
      expect(onExpire).not.toHaveBeenCalled();
      await act(async () => jest.advanceTimersByTime(1));
      // Its time is up: it is on its way out, and the step waits for the 200 ms exit, so the work
      // the step sets off does not land in the exit's first frames.
      expect(leaving(1)).toBe(true);
      expect(onExpire).not.toHaveBeenCalled();
      await act(async () => jest.advanceTimersByTime(200));
      expect(onExpire).toHaveBeenCalledTimes(1);
      await act(async () => jest.advanceTimersByTime(10_000));
      expect(onExpire).toHaveBeenCalledTimes(1);
    });

    it('can no longer be undone once its time is up', async () => {
      const onPress = jest.fn();
      const onExpire = jest.fn();
      await renderAsker({ label: 'Undo', onPress }, onExpire);
      await act(async () => fireEvent.press(screen.getByText('Delete')));
      await act(async () => jest.advanceTimersByTime(5000));
      await act(async () => fireEvent.press(screen.getByText('Undo', { includeHiddenElements: true })));
      await act(async () => jest.advanceTimersByTime(200));
      expect(onPress).not.toHaveBeenCalled();
      expect(onExpire).toHaveBeenCalledTimes(1);
    });

    it('runs it at once when a newer toast arrives during the exit', async () => {
      const onExpire = jest.fn();
      await renderAsker({ label: 'Undo', onPress: jest.fn() }, onExpire);
      await act(async () => fireEvent.press(screen.getByText('Delete')));
      await act(async () => jest.advanceTimersByTime(5000));
      await act(async () => fireEvent.press(screen.getByText('Save')));
      expect(onExpire).toHaveBeenCalledTimes(1);
      await act(async () => jest.advanceTimersByTime(1000));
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

    it('runs it at once when a newer toast replaces it, and once a swipe has sent it off', async () => {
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
      expect(onExpire).toHaveBeenCalledTimes(1);
      await act(async () => jest.advanceTimersByTime(300));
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

    // Headcount: the first mark after "Start new stop" sends the toast off itself, so the mark lands
    // on the new stop. It must still work while the toast is playing its exit.
    it('runs it at once when the screen sends the toast off during its exit, and only once', async () => {
      const onExpire = jest.fn();
      await renderAsker({ label: 'Undo', onPress: jest.fn() }, onExpire);
      await act(async () => fireEvent.press(screen.getByText('Delete')));
      await act(async () => jest.advanceTimersByTime(5000));
      expect(onExpire).not.toHaveBeenCalled();
      await act(async () => fireEvent.press(screen.getByText('Go on')));
      expect(onExpire).toHaveBeenCalledTimes(1);
      await act(async () => jest.advanceTimersByTime(10_000));
      expect(onExpire).toHaveBeenCalledTimes(1);
    });

    it('runs it at once when the screen sends the toast off while a swipe is carrying it away', async () => {
      const onExpire = jest.fn();
      await renderAsker({ label: 'Undo', onPress: jest.fn() }, onExpire);
      await act(async () => fireEvent.press(screen.getByText('Delete')));
      const finger = createGestureController(getByGestureTestId('toast-1-pan'));
      await act(async () => {
        finger.begin();
        finger.activate();
        finger.update({ translationY: 60 });
        finger.end({ translationY: 60, velocityY: 100 });
      });
      expect(onExpire).not.toHaveBeenCalled();
      await act(async () => fireEvent.press(screen.getByText('Go on')));
      expect(onExpire).toHaveBeenCalledTimes(1);
      await act(async () => jest.advanceTimersByTime(1000));
      expect(onExpire).toHaveBeenCalledTimes(1);
    });

    it('does not undo when its time ran out in the frame before Undo was pressed', async () => {
      const onPress = jest.fn();
      const onExpire = jest.fn();
      await renderAsker({ label: 'Undo', onPress }, onExpire);
      await act(async () => fireEvent.press(screen.getByText('Delete')));
      const undo = screen.getByRole('button', { name: 'Undo' });
      // The time runs out and Undo is pressed before the toast is drawn leaving.
      await act(async () => {
        jest.advanceTimersByTime(5000);
        fireEvent.press(undo);
      });
      await act(async () => jest.advanceTimersByTime(200));
      expect(onPress).not.toHaveBeenCalled();
      expect(onExpire).toHaveBeenCalledTimes(1);
    });
  });
});
