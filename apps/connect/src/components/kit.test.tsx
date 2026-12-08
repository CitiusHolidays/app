import { fireEvent, screen } from '@testing-library/react-native';
import { Linking, StyleSheet } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { renderWithTheme } from '@/test/render';

import { CallButton, Screen, ScreenList, TickStrip } from './kit';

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

/** One node from the rendered tree. */
type Node = ReturnType<typeof screen.getByRole>;

describe('TickStrip', () => {
  const delays = () =>
    screen
      .getByLabelText('60 of 60 marked here')
      .children.map((tick) => (StyleSheet.flatten((tick as Node).props.style) as { transitionDelay?: number }).transitionDelay ?? 0);

  it('turns a full group green in one sweep of under 300 ms, however many ticks there are', async () => {
    await renderWithTheme(<TickStrip marked={60} total={60} />);
    // Was 12 ms a tick: 708 ms for 60 ticks.
    expect(Math.max(...delays())).toBe(240);
    expect(delays()[0]).toBe(0);
  });

  it('turns every tick at once under reduced motion', async () => {
    const reduced = jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
    await renderWithTheme(<TickStrip marked={60} total={60} />);
    expect(new Set(delays())).toEqual(new Set([0]));
    reduced.mockRestore();
  });
});
