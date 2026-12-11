import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { CountLabel } from './count-block';
import { BusCaption } from './roster-rows';

const tally = { here: 0, id: 'b1', label: 'B01', total: 160 };

describe('BusCaption', () => {
  const window = Dimensions.get('window');
  const textSize = async (fontScale: number) => {
    await act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
  };
  afterEach(() => textSize(window.fontScale));

  const captionRow = () => screen.getByText('B01').parent!;

  it('keeps the bus and its count on one line at the default text size', async () => {
    await textSize(1);
    await renderWithTheme(<BusCaption first meter={null} tally={tally} />);
    expect(StyleSheet.flatten(captionRow().props.style)).toMatchObject({ flexDirection: 'row' });
    expect(screen.getByText('B01').props.numberOfLines).toBe(1);
  });

  it('puts the count under the bus at large text, so the name is never squeezed (AX5: "B01" drawn as "B")', async () => {
    await textSize(3.1);
    await renderWithTheme(<BusCaption first meter={null} tally={tally} />);
    expect(StyleSheet.flatten(captionRow().props.style).flexDirection ?? 'column').toBe('column');
    expect(screen.getByText('B01').props.numberOfLines).toBeUndefined();
    expect(screen.getByText('160 travelling')).toBeOnTheScreen();
  });
});

describe('CountLabel', () => {
  const window = Dimensions.get('window');
  const textSize = async (fontScale: number) => {
    await act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
  };
  afterEach(() => textSize(window.fontScale));

  it('wraps what is counted where at large text, instead of cutting it to "Headcount…" (AX5)', async () => {
    await textSize(1);
    await renderWithTheme(<CountLabel text="Headcount · Start of day" />);
    expect(screen.getByText('Headcount · Start of day').props.numberOfLines).toBe(1);
    await textSize(3.1);
    expect(screen.getByText('Headcount · Start of day').props.numberOfLines).toBeUndefined();
  });
});
