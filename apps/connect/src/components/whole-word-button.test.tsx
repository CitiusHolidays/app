import { act, screen } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import { connectThemes } from '@/lib/theme';
import { renderWithTheme } from '@/test/render';

import { WholeWordButton } from './whole-word-button';

const window = Dimensions.get('window');
const phone = (width: number, fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale, width }, window: { ...window, fontScale, width } }));
afterEach(() => phone(window.width, window.fontScale));

/** "headcount" in Allo SemiBold, in ems: the sum of its letters' widths in the font file. */
const HEADCOUNT = 5.104;
/** Today's card: the screen's margin and the card's padding. */
const INSET = 40;
const LARGEST_IOS = 3.571;

describe('WholeWordButton', () => {
  it.each([320, 360, 375, 390, 402, 440])('keeps "headcount" on one line at the largest iPhone text, %i points wide', async (width) => {
    await phone(width, LARGEST_IOS);
    await renderWithTheme(<WholeWordButton inset={INSET} label="Take headcount" />);
    const cap = Number(screen.getByText('Take headcount').props.maxFontSizeMultiplier);
    const room = width - INSET * 2 - 18;
    expect(HEADCOUNT * connectThemes.light.type.bodyStrong.fontSize * Math.min(cap, LARGEST_IOS)).toBeLessThanOrEqual(room);
    // It still grows well past the default size.
    expect(cap).toBeGreaterThan(2);
  });

  it('leaves the text at its own size, however small the phone', async () => {
    await phone(120, 1);
    await renderWithTheme(<WholeWordButton inset={INSET} label="Take headcount" />);
    expect(screen.getByText('Take headcount').props.maxFontSizeMultiplier).toBe(1);
  });
});
