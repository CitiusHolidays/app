import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { CountLabel } from './count-block';
import { BusCaption, MarkRow } from './roster-rows';

const tally = { here: 0, id: 'b1', label: 'B01', total: 160 };

describe('BusCaption', () => {
  const window = Dimensions.get('window');
  const textSize = async (fontScale: number) => {
    await act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
  };
  afterEach(() => textSize(window.fontScale));

  const captionRow = () => screen.getByText('B01 · 160 travelling').parent!;

  it('keeps the bus and its count on one line at the default text size, in one sentence', async () => {
    await textSize(1);
    await renderWithTheme(<BusCaption first meter={null} tally={tally} />);
    expect(StyleSheet.flatten(captionRow().props.style)).toMatchObject({ flexDirection: 'row' });
    expect(screen.getByText('B01 · 160 travelling').props.numberOfLines).toBe(1);
  });

  it('puts the count under the bus at large text, so the name is never squeezed (AX5: "B01" drawn as "B")', async () => {
    await textSize(3.1);
    await renderWithTheme(<BusCaption first meter={null} tally={tally} />);
    expect(StyleSheet.flatten(captionRow().props.style).flexDirection ?? 'column').toBe('column');
    expect(screen.getByText('B01 · 160 travelling').props.numberOfLines).toBeUndefined();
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

describe('MarkRow', () => {
  const window = Dimensions.get('window');
  const textSize = async (fontScale: number) => {
    await act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
  };
  afterEach(() => textSize(window.fontScale));

  it('gives the name the whole width under the face and mark at large text, instead of "Testg…" (AX5)', async () => {
    await textSize(1);
    await renderWithTheme(<MarkRow here={false} last name="Aanya Testguest" onPress={jest.fn()} status="Not marked" />);
    const name = () => screen.getByText('Aanya Testguest');
    expect(name().props.numberOfLines).toBe(2);
    // Side by side: the words sit in the row beside the face.
    expect(StyleSheet.flatten(name().parent!.parent!.props.style)).toMatchObject({ flexDirection: 'row' });
    await textSize(3.571);
    expect(name().props.numberOfLines).toBeUndefined();
    expect(screen.getByText('Not marked').props.numberOfLines).toBeUndefined();
    // Stacked: the words' container is a column under the face and mark's own row.
    expect(StyleSheet.flatten(name().parent!.parent!.props.style)).not.toHaveProperty('flexDirection', 'row');
  });
});
