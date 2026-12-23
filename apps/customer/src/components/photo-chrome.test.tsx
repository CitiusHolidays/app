import { customerTheme } from '@citius/ui';
import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { GlassChip, TimingPill, TripProgress } from './photo-chrome';

const { nowMark, nowOnLight, navy, onNavy, onNavyOff } = customerTheme.color;
const fillOf = (node: unknown) => (StyleSheet.flatten((node as { props: { style?: never } }).props.style) as { backgroundColor?: string } | undefined)?.backgroundColor;

describe('the frosted chip on a photo', () => {
  it('keeps one line on a card of fixed height', async () => {
    await renderWithTheme(<GlassChip label="You: Asha Testguest" />);
    expect(screen.getByText('You: Asha Testguest').props.numberOfLines).toBe(1);
  });

  it('wraps on the lead cover, which grows with its words, so a long name keeps its end at large text', async () => {
    await renderWithTheme(<GlassChip label="You: Asha Testguest" wrap />);
    expect(screen.getByText('You: Asha Testguest').props.numberOfLines).toBeUndefined();
  });
});

describe("a trip's days", () => {
  it('draws the days gone in white, today in orange and the days to come faint', async () => {
    await renderWithTheme(<TripProgress timing={{ day: 3, kind: 'progress', total: 5 }} />);
    expect(screen.getByTestId('trip-progress-segments').children.map(fillOf)).toEqual([onNavy, onNavy, nowMark, onNavyOff, onNavyOff]);
  });

  it('ends the line of a long trip in orange, at today', async () => {
    await renderWithTheme(<TripProgress timing={{ day: 10, kind: 'progress', total: 40 }} />);
    const today = screen.getByTestId('trip-progress-today');
    expect(fillOf(today)).toBe(nowMark);
    expect(fillOf(today.parent)).toBe(onNavy);
  });

  it.each([
    ['orange while the trip is under way', true, nowOnLight],
    ['navy before and after it', false, navy],
  ])('writes the timing in %s', async (_name, live, colour) => {
    await renderWithTheme(<TimingPill live={live} text="Soon" />);
    expect(StyleSheet.flatten(screen.getByText('S', { includeHiddenElements: true }).props.style).color).toBe(colour);
  });
});
