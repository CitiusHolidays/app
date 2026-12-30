import type { ScheduleStep } from '@citius/core/src/schedule';
import { customerTheme } from '@citius/ui';
import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import type { TripMap } from '@/features/map/use-trip-map';

import { all, type Drawn, layOut } from '@/test/touch';

import { DayPager } from './day-pager';
import type { MapPagerProps } from './map-pager';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
const mockPager = jest.fn();
let mockTripMap: TripMap;
jest.mock('@/features/map/map-built', () => ({ MAP_BUILT: true }));
jest.mock('@/features/map/use-trip-map', () => ({ useTripMap: () => mockTripMap }));
jest.mock('./map-pager', () => ({
  // As wide as the real pager makes its cards.
  MapPager: ({ pages, renderCard, ...rest }: { pages: unknown[]; renderCard: (page: unknown, width: number) => React.ReactNode }) =>
    (mockPager(rest), pages).map((page) => renderCard(page, Math.round((jest.requireActual('react-native').Dimensions.get('window').width - 40) * 0.84))),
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

  it('gives a title a third line where the card has the room, and keeps its height, at every usual text size', async () => {
    const long = 'Shalimar Bagh and Nishat Bagh in the morning';
    const days = [
      { ...step, text: 'Free day' },
      { ...step, text: long },
      { ...step, state: 'current' as const, text: long },
      { ...step, text: `${long}\nEvening free` },
    ];
    const lines: (number | undefined)[][] = [];
    const pictures: { drawn: Drawn; fontScale: number; width: number }[] = [];
    for (const fontScale of [1, 1.1, 1.3]) {
      await size({ ...before, fontScale, width: 402 });
      for (const day of days) {
        const { unmount } = await renderWithTheme(<DayPager initialIndex={0} steps={[day]} />);
        pictures.push({ drawn: screen.toJSON() as unknown as Drawn, fontScale, width: 402 });
        lines.push([screen.getByText(day.text.split('\n')[0]!).props.numberOfLines]);
        await unmount();
      }
    }
    // With words under the date, or larger ones, there is no room.
    expect(lines.flat()).toEqual([2, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2]);
    const roots = layOut(pictures);
    const free = (one: Drawn): Drawn => ({ ...one, children: one.children?.map((child) => (typeof child === 'string' ? child : free(child))) ?? null, props: { ...one.props, numberOfLines: undefined } });
    const whole = layOut(pictures.map((picture) => ({ ...picture, drawn: free(picture.drawn) })));
    const title = (root: (typeof roots)[number]) => all(root).find(({ drawn: { type } }) => type === 'Text')!.box[3];
    for (const index of [1, 2]) {
      expect(roots[index]!.box[3]).toBe(roots[0]!.box[3]);
      expect(title(roots[index]!)).toBe(title(whole[index]!));
      // Two lines more than "Free day".
      expect(title(roots[index]!) - title(roots[0]!)).toBe(2 * customerTheme.type.section.lineHeight);
    }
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

describe('the days on the map', () => {
  const told = () => mockPager.mock.lastCall![0] as MapPagerProps<ScheduleStep>;
  const days = [
    { ...step, dayLabel: null, key: 'intro', text: 'Welcome' },
    { ...step, key: 'day-1-1', state: 'done' as const, text: 'Arrive in Srinagar' },
    { ...step, dayLabel: 'Day 2', key: 'day-2-2', state: 'current' as const, text: 'Free day' },
  ];

  it('pins each day where it is spent, numbered as the days are, and leaves out one with no place', async () => {
    const srinagar = { lat: 34.084, lng: 74.797, name: 'Srinagar' };
    mockTripMap = { check: false, from: null, keptAt: () => null, known: true, online: true, piece: { bytes: null, save: jest.fn(), state: 'none' }, ready: true, places: { 'day-1-1-0': srinagar }, takeCopy: jest.fn(), whole: [] };
    await renderWithTheme(<DayPager initialIndex={0} steps={days} trip={{ destination: 'Kashmir', hotels: '', tripId: 't' }} />);
    expect(told().map).toBe(mockTripMap);
    expect(told().stops).toEqual([
      { at: srinagar, key: 'day-1-1', label: 'Day\u00a01, Srinagar', look: 'done', open: { at: srinagar, query: 'Srinagar' }, title: 'Srinagar' },
      { at: null, key: 'day-2-2', label: 'Day\u00a02', look: 'live', open: null, title: '' },
    ]);
    // The line before the first day belongs to it.
    expect(told().pageStops).toEqual([0, 0, 1]);
  });

  it('has the cards alone where it is not told the trip', async () => {
    await renderWithTheme(<DayPager initialIndex={0} steps={days} />);
    expect(told().map).toBeNull();
  });
});
