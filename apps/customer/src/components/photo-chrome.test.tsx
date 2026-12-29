import { customerTheme } from '@citius/ui';
import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { timingText } from '@/features/trips/labels';
import type { TripTiming } from '@/features/trips/model';
import { createI18n } from '@/i18n/create-i18n';
import { languageFor } from '@/i18n/languages';
import { renderWithTheme } from '@/test/render';

import { GlassChip, TimingPill, TripProgress } from './photo-chrome';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://example.com' }));
const mockIcon = jest.fn((_props: { ios: string; size?: number }) => null);
jest.mock('@citius/ui', () => ({ ...jest.requireActual('@citius/ui'), Icon: (props: { ios: string; size?: number }) => mockIcon(props) }));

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

  it('grows the mark with the words', async () => {
    const window = Dimensions.get('window');
    try {
      for (const fontScale of [1, 3.1]) {
        await act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
        const view = await renderWithTheme(<TimingPill live text="Soon" />);
        expect(StyleSheet.flatten(screen.getByTestId('timing-dot').props.style)).toMatchObject({ height: Math.round(8 * fontScale), width: Math.round(8 * fontScale) });
        await view.unmount();
        const before = await renderWithTheme(<TimingPill live={false} text="Soon" />);
        expect(mockIcon.mock.lastCall?.[0]).toMatchObject({ ios: 'airplane', size: Math.round(13 * fontScale) });
        await before.unmount();
      }
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });

  it.each([
    ['orange while the trip is under way', true, nowOnLight],
    ['navy before and after it', false, navy],
  ])('writes the timing in %s', async (_name, live, colour) => {
    await renderWithTheme(<TimingPill live={live} text="Soon" />);
    expect(StyleSheet.flatten(screen.getByText('S', { includeHiddenElements: true }).props.style).color).toBe(colour);
  });

  it.each(['en', 'hi'])('draws no letter torn from its word, whatever it can say (%s)', async (code) => {
    const i18n = createI18n(languageFor(code)!);
    const days = [0, 1, 2, 12, 365].map((count): TripTiming => ({ days: count, kind: 'countdown' }));
    const timings: TripTiming[] = [...days, { day: 3, kind: 'progress', total: 8 }, { day: 12, kind: 'progress', total: 21 }, { kind: 'done' }, { kind: 'unknown' }];
    for (const timing of timings) {
      const text = timingText(i18n, timing);
      const view = await renderWithTheme(<TimingPill live text={text} />);
      const drawn = screen.getAllByText(/./s, { includeHiddenElements: true }).map((piece) => String(piece.props.children));
      expect(drawn.filter((piece) => /^[\p{M}\u200c\u200d]/u.test(piece))).toEqual([]);
      expect(drawn.join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''));
      // The words of a script whose letters join are whole; its figures still roll one by one.
      for (const word of text.match(/\p{Script=Devanagari}[\p{Script=Devanagari}\p{M}]*/gu) ?? []) expect(drawn).toContain(word);
      for (const figure of text.match(/\d/g) ?? []) expect(drawn).toContain(figure);
      await view.unmount();
    }
  });
});
