import { baselineDrop, staffThemes } from '@citius/ui';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { AnswerWords, CountLabel } from './count-block';
import { BusCaption, MarkRow } from './roster-rows';

const tally = { here: 0, id: 'b1', label: 'B01', total: 160 };

describe('BusCaption', () => {
  const window = Dimensions.get('window');
  const textSize = async (fontScale: number) => {
    await act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
  };
  afterEach(() => textSize(window.fontScale));

  it('is one line at the default text size, and wraps at large text instead of being cut (AX5)', async () => {
    await textSize(1);
    await renderWithTheme(<BusCaption meter={null} tally={tally} />);
    const line = () => screen.getByText('B01 · 160 travellers');
    expect(line().props.numberOfLines).toBe(1);
    await textSize(3.1);
    expect(line().props.numberOfLines).toBeUndefined();
  });

  it('is heard with the bus’s departure window and passport note, which are not drawn', async () => {
    await renderWithTheme(<BusCaption meter={null} note="Passports · Opens on 4 Nov" tally={tally} window="Travels 5 Nov – 10 Nov" />);
    expect(screen.getByRole('header', { name: 'B01 · 160 travellers, Travels 5 Nov – 10 Nov, Passports · Opens on 4 Nov' })).toBeOnTheScreen();
    expect(screen.queryByText(/Travels/)).toBeNull();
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

describe('the words beside a large number', () => {
  const window = Dimensions.get('window');
  const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
  afterEach(() => textSize(window.fontScale));

  it('sit on the number’s baseline', async () => {
    await textSize(1);
    await renderWithTheme(<AnswerWords figure={56} text="of 42 have seen it" />);
    const { figure, secondary } = staffThemes.light.type;
    const raise = Math.round(baselineDrop('figure', figure.fontSize, figure.lineHeight) - baselineDrop('sans', secondary.fontSize, secondary.lineHeight));
    expect(raise).toBeGreaterThan(0);
    expect(StyleSheet.flatten(screen.getByText('of 42 have seen it').props.style)).toMatchObject({ paddingBottom: raise });
  });

  it('are not raised once they have wrapped under it, which left a gap (AX5)', async () => {
    await textSize(2);
    await renderWithTheme(<AnswerWords figure={75} text="of 42 have seen it" />);
    const words = () => screen.getByText('of 42 have seen it');
    const lay = (y: number) => fireEvent(words(), 'layout', { nativeEvent: { layout: { height: 42, width: 200, x: 0, y } } });
    await lay(20);
    expect(StyleSheet.flatten(words().props.style).paddingBottom).toBeGreaterThan(0);
    await lay(81);
    expect(StyleSheet.flatten(words().props.style)).toMatchObject({ paddingBottom: 0 });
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

describe('MarkRow', () => {
  const window = Dimensions.get('window');
  const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
  afterEach(() => textSize(window.fontScale));

  it('gives the name the width the avatar and the mark leave, worked out again after large text', async () => {
    await textSize(3.1);
    await renderWithTheme(<MarkRow here={false} last name="Asha Example" onPress={jest.fn()} status="Not yet" />);
    const words = () => StyleSheet.flatten(screen.getByText('Asha Example').parent!.props.style);
    expect(words()).toEqual({ gap: 2 });
    await textSize(1);
    // Not `flex: 1`: the phone keeps that basis from the large text, as tall as the words were there.
    expect(words()).toEqual({ flexGrow: 1, gap: 2, width: 0 });
  });
});
