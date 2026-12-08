import { motion } from '@citius/ui';
import { fireEvent, screen } from '@testing-library/react-native';
import { Linking, StyleSheet } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { renderWithTheme, withTheme } from '@/test/render';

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
