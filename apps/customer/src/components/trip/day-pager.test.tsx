import type { ScheduleStep } from '@citius/core/src/schedule';
import { customerTheme } from '@citius/ui';
import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { DayPager } from './day-pager';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('./map-pager', () => ({
  // As wide as the real pager makes its cards.
  MapPager: ({ pages, renderCard }: { pages: unknown[]; renderCard: (page: unknown, width: number) => React.ReactNode }) =>
    pages.map((page) => renderCard(page, Math.round((jest.requireActual('react-native').Dimensions.get('window').width - 40) * 0.84))),
}));
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const i18n = createI18n(jest.requireActual('@/i18n/languages').languageFor('en'));
  return { useI18n: () => i18n };
});

const step: ScheduleStep = { date: new Date(2026, 11, 23).getTime(), dayLabel: 'Day 1', key: 'd1', state: 'upcoming', text: 'Land in Tokyo. Shinjuku by night, then dinner at Omoide Yokocho\nWarm layers and comfortable shoes for the walk back to the hotel' };
const before = Dimensions.get('window');
const size = (window: typeof before) => act(async () => Dimensions.set({ screen: window, window }));
afterEach(() => size(before));

describe('a day’s card', () => {
  it.each([360, 402])('at the largest text on a phone %i wide, leaves out whole words and never cuts one', async (width) => {
    await size({ ...before, fontScale: 3.1, width });
    await renderWithTheme(<DayPager initialIndex={0} steps={[step]} />);
    for (const [start, whole] of [
      [/^Land in/, 'Land in Tokyo. Shinjuku by night, then dinner at Omoide Yokocho'],
      [/^Warm/, 'Warm layers and comfortable shoes for the walk back to the hotel'],
    ] as const) {
      const text = screen.getByText(start);
      // The phone is given no line to cut at.
      expect(text.props.numberOfLines).toBeUndefined();
      const kept = String(text.props.children).replace(/…$/, '');
      expect(kept).not.toBe(whole);
      expect(whole.startsWith(kept)).toBe(true);
      expect(whole.slice(kept.length)).toMatch(/^[ .,]/);
    }
    // Nothing is lost to a screen reader.
    expect(screen.getByLabelText(/Omoide Yokocho, .*walk back to the hotel$/)).toBeOnTheScreen();
  });

  it('is as it was at the usual size', async () => {
    await size({ ...before, fontScale: 1, width: 402 });
    await renderWithTheme(<DayPager initialIndex={0} steps={[step]} />);
    expect(screen.getByText(/Omoide Yokocho$/).props.numberOfLines).toBe(2);
  });

  // The word as a browser draws it in the title face and its tracking, in ems; the card's room at 360 wide.
  const THIRUVANANTHAPURAM = 8.668;
  const ROOM = 237;

  it.each([1, 1.3, 2])('keeps a name longer than the card whole, a little under its normal size, with text at %sx', async (fontScale) => {
    await size({ ...before, fontScale, width: 360 });
    await renderWithTheme(<DayPager initialIndex={0} steps={[{ ...step, text: 'Thiruvananthapuram and the backwaters' }]} />);
    // The rest of the title follows.
    const { maxFontSizeMultiplier, style } = screen.getByText('Thiruvananthapuram and the backwaters').props;
    const { fontSize } = StyleSheet.flatten(style);
    const drawn = fontSize * Math.min(fontScale, maxFontSizeMultiplier);
    expect(THIRUVANANTHAPURAM * drawn).toBeLessThanOrEqual(ROOM);
    expect(fontSize).toBeGreaterThanOrEqual(0.8 * customerTheme.type.section.fontSize);
    expect(drawn).toBeGreaterThan(0.9 * customerTheme.type.section.fontSize);
  });

  it('leaves a title whose words fit at its normal size', async () => {
    await size({ ...before, fontScale: 1, width: 360 });
    await renderWithTheme(<DayPager initialIndex={0} steps={[{ ...step, text: 'Mahabalipuram by the sea' }]} />);
    expect(StyleSheet.flatten(screen.getByText('Mahabalipuram by the sea').props.style).fontSize).toBe(customerTheme.type.section.fontSize);
  });
});
