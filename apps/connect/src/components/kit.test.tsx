import { motion, space } from '@citius/ui';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { useRef } from 'react';
import { AccessibilityInfo, Linking, Platform, Pressable, StyleSheet, Text } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { renderWithTheme, withTheme } from '@/test/render';

import { ToastProvider, useToast } from '@/lib/toast';

import { CallButton, EveryoneSeal, Screen, ScreenList } from './kit';

describe('the status bar backdrop', () => {
  const backdropHeight = () => StyleSheet.flatten(screen.getByTestId('status-bar-backdrop', { includeHiddenElements: true }).props.style).height;

  it('covers the status bar on tab screens, plain and listed, with a short fade under it', async () => {
    // The test frame's status bar is 47pt.
    await renderWithTheme(<Screen title="Me">{null}</Screen>);
    expect(backdropHeight()).toBe(55);
    await renderWithTheme(<ScreenList data={[]} keyExtractor={String} renderItem={() => null} title="Inbox" />);
    expect(backdropHeight()).toBe(55);
  });

  it('leaves stack screens to their header', async () => {
    await renderWithTheme(<Screen tabBar={false}>{null}</Screen>);
    expect(screen.queryByTestId('status-bar-backdrop', { includeHiddenElements: true })).toBeNull();
  });
});

describe('the room below a scrolling screen', () => {
  const room = () => StyleSheet.flatten(screen.getByTestId('bottom-room', { includeHiddenElements: true }).props.style).height;
  const timing = jest.mocked(Reanimated.withTiming);

  /** A tab screen with a button that shows a toast, and one that sends it on its way. */
  function Deleting() {
    const toast = useToast();
    const leave = useRef<() => void>(() => undefined);
    return (
      <>
        <Pressable onPress={() => (leave.current = toast('Expense deleted', 'removed', { action: { label: 'Undo', onPress: () => undefined } }))}>
          <Text>Delete</Text>
        </Pressable>
        <Pressable onPress={() => leave.current()}>
          <Text>Go on</Text>
        </Pressable>
      </>
    );
  }

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'], now: 0 });
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('on iOS tab screens is only a gap: the system already insets the content for the tab bar and its accessory', async () => {
    expect(Platform.OS).toBe('ios');
    await renderWithTheme(<Screen title="Expenses">{null}</Screen>);
    expect(room()).toBe(space.lg);
    await renderWithTheme(<ScreenList data={[]} keyExtractor={String} renderItem={() => null} title="Trip" />);
    expect(room()).toBe(space.lg);
  });

  it('keeps the home indicator clear on a stack screen, which the system does not inset', async () => {
    await renderWithTheme(<Screen tabBar={false}>{null}</Screen>);
    // The test frame's home indicator is 34 pt.
    expect(room()).toBe(34 + space.xxl);
  });

  it('grows at once for a toast, and eases shut with its exit as it leaves, so content at the end glides back (F3)', async () => {
    await renderWithTheme(
      <ToastProvider>
        <Screen title="Expenses">
          <Deleting />
        </Screen>
      </ToastProvider>,
    );
    timing.mockClear();
    await act(async () => fireEvent.press(screen.getByText('Delete')));
    await act(async () => fireEvent(screen.getByTestId('toast-1'), 'layout', { nativeEvent: { layout: { height: 90 } } }));
    // Growing is not animated: the toast's own height with the gap above it is there at once.
    expect(timing).not.toHaveBeenCalledWith(expect.any(Number), expect.objectContaining({ duration: motion.toastOut }));

    timing.mockClear();
    await act(async () => fireEvent.press(screen.getByText('Go on')));
    expect(timing).toHaveBeenCalledWith(space.lg, expect.objectContaining({ duration: motion.toastOut }));
  });
});

describe('CallButton', () => {
  it('dials only the digits and + of a number typed with spaces, dashes and notes', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderWithTheme(<CallButton name="Asha Example" phone="+91 90000-00000 (mobile)" />);
    fireEvent.press(screen.getByRole('button', { name: 'Call Asha Example' }));
    expect(openURL).toHaveBeenCalledWith('tel:+919000000000');
    openURL.mockRestore();
  });
});

describe('EveryoneSeal', () => {
  const seal = () => StyleSheet.flatten(screen.getByTestId('everyone-seal', { includeHiddenElements: true }).props.style) as { opacity?: number; transform?: unknown };

  it('stands still when the screen opens with everyone already here', async () => {
    await renderWithTheme(<EveryoneSeal shown />);
    expect(seal().transform).toBeUndefined();
    expect(seal().opacity).toBeUndefined();
  });

  // The test's shared values hold their start, so the style is the pop's first frame.
  it('pops from 85% when the last tap completes the count (I8), and again after an unmark', async () => {
    const view = await renderWithTheme(<EveryoneSeal shown={false} />);
    expect(screen.queryByTestId('everyone-seal', { includeHiddenElements: true })).toBeNull();
    await view.rerender(withTheme(<EveryoneSeal shown />));
    expect(seal()).toMatchObject({ opacity: 0, transform: [{ scale: motion.scale.popFrom }] });

    const still = await renderWithTheme(<EveryoneSeal shown />);
    await still.rerender(withTheme(<EveryoneSeal shown={false} />));
    await still.rerender(withTheme(<EveryoneSeal shown />));
    expect(seal()).toMatchObject({ transform: [{ scale: motion.scale.popFrom }] });
  });

  it('fades in without a scale under reduced motion', async () => {
    const reduced = jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
    const view = await renderWithTheme(<EveryoneSeal shown={false} />);
    await view.rerender(withTheme(<EveryoneSeal shown />));
    expect(seal()).toEqual(expect.objectContaining({ opacity: 0 }));
    expect(seal().transform).toBeUndefined();
    reduced.mockRestore();
  });
});
