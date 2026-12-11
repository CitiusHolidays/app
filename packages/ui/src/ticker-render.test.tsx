import { render as renderBare, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';

import { ThemeProvider } from './primitives';
import { Ticker } from './ticker';
import { motion, staffTheme } from './tokens';

const themed = (node: ReactElement) => <ThemeProvider theme={staffTheme}>{node}</ThemeProvider>;
const render = async (node: ReactElement) => {
  const view = await renderBare(themed(node));
  return { rerender: (next: ReactElement) => view.rerender(themed(next)) };
};

type Frame = { opacity?: number; transform?: { translateY: number }[] };
interface Rolling {
  animationDuration?: number;
  animationName?: { from: Frame; to: Frame };
}

/** The animation on the view holding `char`'s glyph (the glyph's parent). */
function rollOf(char: string, index = 0): Rolling {
  const glyph = screen.getAllByText(char, { includeHiddenElements: true })[index]!;
  return StyleSheet.flatten(glyph.parent?.props.style ?? {}) as Rolling;
}

const travelOf = (frame: Frame | undefined) => frame?.transform?.[0]?.translateY ?? 0;

describe('Ticker', () => {
  it('shows its first value still', async () => {
    await render(<Ticker preset="frequent" value="12" />);
    expect(rollOf('2').animationName).toBeUndefined();
  });

  it('rolls a growing count up: the new digit rises from below, the old one leaves upward', async () => {
    const { rerender } = await render(<Ticker preset="frequent" value="12" />);
    await rerender(<Ticker preset="frequent" value="13" />);
    const arriving = rollOf('3');
    expect(travelOf(arriving.animationName?.from)).toBe(motion.distance.micro);
    expect(arriving.animationDuration).toBe(motion.ticker.frequent.enter);
    const leaving = rollOf('2');
    expect(travelOf(leaving.animationName?.to)).toBe(-motion.distance.micro);
    expect(leaving.animationDuration).toBe(motion.ticker.frequent.exit);
    // The tens did not change, so they hold still.
    expect(rollOf('1').animationName).toBeUndefined();
  });

  it('rolls a falling count down', async () => {
    const { rerender } = await render(<Ticker preset="frequent" value="13" />);
    await rerender(<Ticker preset="frequent" value="12" />);
    expect(travelOf(rollOf('2').animationName?.from)).toBe(-motion.distance.micro);
    expect(travelOf(rollOf('3').animationName?.to)).toBe(motion.distance.micro);
  });

  it('times the default preset for occasional values', async () => {
    const { rerender } = await render(<Ticker value="Day 3 of 8" />);
    await rerender(<Ticker value="Day 4 of 8" />);
    expect(rollOf('4').animationDuration).toBe(motion.ticker.default.enter);
    expect(rollOf('3').animationDuration).toBe(motion.ticker.default.exit);
  });

  it('is one label for screen readers, or silent inside a block that says it', async () => {
    const { rerender } = await render(<Ticker value="9 of 14" />);
    expect(screen.getByLabelText('9 of 14')).toBeOnTheScreen();
    // Its single glyphs are not read on their own (TalkBack listed "9", "1", "4" and a blank).
    expect(screen.queryAllByText(/./)).toHaveLength(0);
    await rerender(<Ticker accessible={false} value="9 of 14" />);
    expect(screen.queryByLabelText('9 of 14')).toBeNull();
  });

  it("wraps between words, never inside one, and keeps a word's glyphs on one line", async () => {
    await render(<Ticker value="Day 3 of 6" />);
    // Each word is a row that does not wrap, inside a row that does: "Day 3 / of 6" at a large
    // size, never "Da / y".
    const word = (char: string) => screen.getAllByText(char, { includeHiddenElements: true })[0]!.parent!.parent!.parent!;
    expect(StyleSheet.flatten(word('D').props.style)).toMatchObject({ flexDirection: 'row', flexWrap: 'nowrap' });
    expect(word('D')).toBe(word('y'));
    expect(word('D')).not.toBe(word('o'));
    expect(StyleSheet.flatten(word('D').parent!.props.style)).toMatchObject({ flexWrap: 'wrap' });
  });

  it("caps its glyphs where a fixed bar asks, else at its role's own cap", async () => {
    const { rerender } = await render(<Ticker value="12" variant="answer" />);
    expect(screen.getAllByText('1', { includeHiddenElements: true })[0]!.props.maxFontSizeMultiplier).toBe(staffTheme.type.answer.maxFontSizeMultiplier);
    await rerender(<Ticker maxFontSizeMultiplier={1.3} value="12" variant="meta" />);
    expect(screen.getAllByText('1', { includeHiddenElements: true })[0]!.props.maxFontSizeMultiplier).toBe(1.3);
  });

  it('keeps to one line at its full width in a fixed bar, so a note beside it gives way instead', async () => {
    await render(<Ticker value="12/40 here" wrap={false} />);
    const line = screen.getAllByText('1', { includeHiddenElements: true })[0]!.parent!.parent!.parent!.parent!;
    expect(StyleSheet.flatten(line.props.style)).toMatchObject({ flexShrink: 0, flexWrap: 'nowrap' });
  });
});
