import type { TripDetail } from '@citius/backend/customer';
import { customerTheme, ThemeProvider } from '@citius/ui';
import { haptic } from '@citius/ui/src/haptics';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { Dimensions, Linking, StyleSheet } from 'react-native';

import PlanScreen from '@/app/trip/[id]/plan';
import { type Drawn, layOut } from '@/test/touch';

const PLAN = [
  'Day 1 (2026-12-06): Arrival in Jaipur. Traditional welcome.',
  'Day 2 (2026-12-07): 08:30 Amber Fort (elephant ride optional), 13:00 Lunch at the hotel; 15:30 Hawa Mahal visit.',
  'Day 3 (2026-12-08): Check-in at Hotel Clarks Amer',
].join('\n');

const DETAIL: TripDetail = {
  announcements: [],
  contacts: [],
  documents: [],
  me: null,
  minors: [],
  plan: { content: PLAN, title: 'Jaipur offsite', updatedAt: new Date(2026, 11, 1).getTime(), version: 2 },
  trip: {
    cover: null,
    destination: 'Jaipur',
    groupName: 'Acme · Jaipur offsite',
    jobCode: 'J1',
    minorCount: 0,
    phase: 'ongoing',
    role: 'traveller',
    travelEndDate: '2026-12-08',
    travelStartDate: '2026-12-06',
    travellerName: 'Asha',
    tripId: 'trip-1',
  },
  updatedAt: 0,
};

let mockTrip: { data: TripDetail | null | undefined; savedAt: number | null; status: string } = { data: DETAIL, savedAt: null, status: 'live' };
let mockOffline = false;
let mockRouteId = 'trip-1';

jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, useLocalSearchParams: () => ({ id: mockRouteId }) }));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }) }));
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const i18n = createI18n(languageFor('en'));
  return { useI18n: () => i18n };
});
// No specimen seed is picked: only a `seed-` trip id draws seeded data.
jest.mock('@/specimens/use-specimen', () => ({ useSeed: () => 'off' }));
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ offline: mockOffline }) }));
jest.mock('@/features/trips/use-trips', () => ({ useTrip: () => mockTrip, useTrips: () => ({ data: undefined, savedAt: null, status: 'loading' }) }));
const mockScrollToIndex = jest.fn();
const mockScrollToOffset = jest.fn();
// Jest lays nothing out, so the virtualised lists would mount a row or two: every row here, in order.
jest.mock('@/components/journeys/animated-list', () => {
  const { View } = jest.requireActual('react-native');
  const { useImperativeHandle } = jest.requireActual('react');
  return {
    AnimatedFlashList: ({ ListHeaderComponent, data, horizontal, keyExtractor, ref, renderItem }: any) => {
      useImperativeHandle(ref, () => ({ scrollToIndex: mockScrollToIndex, scrollToOffset: mockScrollToOffset }));
      return (
        <View style={horizontal ? { flexDirection: 'row' } : undefined} testID={horizontal ? 'pager' : 'list'}>
          {ListHeaderComponent}
          {data.map((item: unknown, index: number) => (
            <View key={keyExtractor(item)}>{renderItem({ index, item })}</View>
          ))}
        </View>
      );
    },
  };
});
// 10:15 on Monday 7 December, the trip's second day.
jest.mock('@citius/core/clock', () => {
  const now = new Date(2026, 11, 7, 10, 15).getTime();
  return {
    ...jest.requireActual('@citius/core/clock'),
    useClock: (_resolution: string, select: (time: number) => unknown) => select(now),
    useNow: () => now,
    useToday: () => new Date(2026, 11, 7).getTime(),
  };
});

const jestWindow = Dimensions.get('window');
/** A phone's window; Jest's own is at double text size. */
const atPhone = (phone: { fontScale: number; height?: number; width?: number }) => {
  const window = { height: 874, scale: 3, width: 402, ...phone };
  return act(async () => Dimensions.set({ screen: window, window }));
};

type Instance = ReturnType<typeof screen.getByText>;

const show = () =>
  render(
    <ThemeProvider theme={customerTheme}>
      <PlanScreen />
    </ThemeProvider>
  );

afterAll(() => atPhone(jestWindow));
beforeEach(async () => {
  await atPhone({ fontScale: 1 });
  jest.clearAllMocks();
  mockTrip = { data: DETAIL, savedAt: null, status: 'live' };
  mockOffline = false;
  mockRouteId = 'trip-1';
});

describe('the day plan', () => {
  it("names today and the next stop in the bar, and leads today's stops with the one now and the next", async () => {
    await show();
    expect(screen.getAllByText(/^Day 2 · Mon/)).toHaveLength(2);
    expect(screen.getByRole('header', { name: /^Day 2 · / })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Next stop: 13:00 · Lunch at the hotel' })).toBeOnTheScreen();
    // 08:30 Amber Fort has begun and 13:00 lunch has not: the fort is now, lunch is up next.
    const list = within(screen.getByTestId('list'));
    expect(list.getByText('Now')).toBeOnTheScreen();
    expect(list.getByText('Up next')).toBeOnTheScreen();
    expect(list.getByText('Amber Fort')).toBeOnTheScreen();
    expect(list.getByText('elephant ride optional')).toBeOnTheScreen();
  });

  it("draws the plan's own days: titles, meeting points, and the maps words as sent", async () => {
    const stop = { endTime: null, id: 's', mapPlace: null, meetingPoint: null, note: null, time: null };
    mockTrip = {
      data: {
        ...DETAIL,
        plan: {
          ...DETAIL.plan!,
          days: [
            { date: '2026-12-06', day: 1, stops: [], title: 'Arrival' },
            { date: '2026-12-07', day: 2, stops: [{ ...stop, mapPlace: 'Amer Fort, Rajasthan', meetingPoint: 'Hotel lobby', place: 'Fort visit', time: '11:00' }, { ...stop, id: 't', place: 'Hawa Mahal' }], title: 'Amer' },
          ],
        },
      },
      savedAt: null,
      status: 'live',
    };
    await show();
    const list = within(screen.getByTestId('list'));
    for (const words of ['Arrival', 'Amer', 'Fort visit', 'Meeting point: Hotel lobby']) expect(list.getByText(words)).toBeOnTheScreen();
    expect(list.queryByText('Traditional welcome')).toBeNull();
    expect(screen.getByRole('button', { name: 'Next stop: 11:00 · Fort visit' })).toBeOnTheScreen();
    expect(within(screen.getByTestId('pager')).getByText('Meeting point: Hotel lobby')).toBeOnTheScreen();
    // The text names a place, but the server sent no map words for it.
    expect(screen.queryByRole('button', { name: 'Find Hawa Mahal in Maps' })).toBeNull();
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    fireEvent.press(screen.getByRole('button', { name: 'Find Fort visit in Maps' }));
    expect(openURL).toHaveBeenCalledWith(expect.stringMatching(/q=Amer%20Fort%2C%20Rajasthan$/));
    openURL.mockRestore();
  });

  it('keeps the next stop on today while a stop with no time is still to come', async () => {
    mockTrip = {
      data: {
        ...DETAIL,
        plan: { ...DETAIL.plan!, content: 'Day 1: Arrival.\nDay 2: Dealers conference at the hotel ballroom, 09:30 to 13:00. Evening beach dinner.\nDay 3: Nusa Penida day cruise.' },
        trip: { ...DETAIL.trip, destination: 'Bali' },
      },
      savedAt: null,
      status: 'live',
    };
    await show();
    const list = within(screen.getByTestId('list'));
    expect(list.getByText('Dealers conference at the hotel ballroom')).toBeOnTheScreen();
    expect(list.getByText('09:30–13:00')).toBeOnTheScreen();
    expect(list.getByText('Now')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Next stop: Evening beach dinner' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Find Dealers conference at the hotel ballroom in Maps' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Find Evening beach dinner in Maps' })).toBeNull();
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    fireEvent.press(screen.getByRole('button', { name: 'Find Nusa Penida day cruise in Maps' }));
    expect(openURL).toHaveBeenCalledWith(expect.stringMatching(/q=Nusa%20Penida%2C%20Bali$/));
    openURL.mockRestore();
  });

  it('offers the maps app only for a stop that names a place', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await show();
    expect(screen.queryByRole('button', { name: 'Find Lunch at the hotel in Maps' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Find Hawa Mahal visit in Maps' }));
    expect(openURL).toHaveBeenCalledWith(expect.stringContaining('Hawa%20Mahal%2C%20Jaipur'));
    openURL.mockRestore();
  });

  it("pages today's stops on the map, one stop on the route for each, opening on the stop now", async () => {
    await show();
    const pager = within(screen.getByTestId('pager'));
    expect(screen.getByRole('button', { name: 'Stop 1 of 3: Amber Fort' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Stop 2 of 3: Lunch at the hotel' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Stop 3 of 3: Hawa Mahal visit' })).toBeOnTheScreen();
    expect(pager.getByText('Day 2 · 08:30')).toBeOnTheScreen();
    expect(pager.getByText('Now')).toBeOnTheScreen();
    expect(pager.getByText('Up next')).toBeOnTheScreen();
    // Not yesterday's or tomorrow's stops.
    expect(pager.queryByText('Arrival in Jaipur')).toBeNull();
  });

  it("draws each stop card in the kit's navy map card", async () => {
    await show();
    let card: Instance | null = within(screen.getByTestId('pager')).getByText('Day 2 · 08:30');
    while (card && !StyleSheet.flatten(card.props.style)?.boxShadow) card = card.parent;
    expect(StyleSheet.flatten(card?.props.style)).toMatchObject({
      backgroundColor: customerTheme.color.mapCard,
      borderRadius: customerTheme.radius.inner,
      boxShadow: 'inset 0px 0px 0px 1px rgba(255, 255, 255, 0.08)',
    });
  });

  it('draws the route as numbered pins on a dotted orange path, ringed in ink', async () => {
    await show();
    const pins = [1, 2, 3].map((number) => screen.getByRole('button', { name: new RegExp(`^Stop ${number} of 3`) }));
    pins.forEach((pin, index) => expect(within(pin).getByText(String(index + 1))).toBeTruthy());
    // Only the stop happening now is orange; the next one waits on paper like any other.
    const looks = pins.map((pin) => {
      const { backgroundColor, borderColor } = StyleSheet.flatten((pin.children[0] as Instance).props.style) ?? {};
      return [backgroundColor, borderColor];
    });
    const { mapBlock, nowMark, paper } = customerTheme.color;
    expect(looks).toEqual([[nowMark, nowMark], [paper, mapBlock], [paper, mapBlock]]);
    // The pins scatter along the curve: not all at one height.
    const tops = pins.map((pin) => StyleSheet.flatten(pin.props.style)?.paddingTop);
    expect(new Set(tops).size).toBeGreaterThan(1);
    const path = screen.getByTestId('route-path', { includeHiddenElements: true });
    expect(path.children.length).toBeGreaterThan(10);
    expect(StyleSheet.flatten((path.children[0] as Instance).props.style)?.backgroundColor).toBe(customerTheme.color.nowMark);
    let ring: Instance | null = null;
    const visit = (node: Instance) => {
      if (StyleSheet.flatten(node.props.style)?.borderColor === customerTheme.color.ink && StyleSheet.flatten(node.props.style)?.position === 'absolute') ring = node;
      for (const child of node.children) if (typeof child !== 'string') visit(child as Instance);
    };
    visit(screen.getByTestId('pager').parent as Instance);
    expect(ring).not.toBeNull();
  });

  it("starts the route's stops on one line, left to right, so a screen reader takes them in the day's order", async () => {
    await show();
    const stops = screen.getAllByRole('button', { name: /^Stop \d of 3/ }).map((stop) => StyleSheet.flatten(stop.props.style) as { height: number; left: number; paddingTop: number; top: number });
    expect(stops.map(({ height, top }) => ({ height, top }))).toEqual(stops.map(() => ({ height: 92, top: 0 })));
    const lefts = stops.map(({ left }) => left);
    expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
    // The pins still stand along the curve.
    expect(new Set(stops.map(({ paddingTop }) => Math.round(paddingTop))).size).toBe(3);
  });

  it('pages to a stop tapped on the route, with one tick for the change and none for the page it is on', async () => {
    await show();
    await fireEvent.press(screen.getByRole('button', { name: 'Stop 3 of 3: Hawa Mahal visit' }));
    expect(mockScrollToOffset).toHaveBeenCalledWith(expect.objectContaining({ offset: expect.any(Number) }));
    expect(mockScrollToOffset.mock.calls[0][0].offset).toBeGreaterThan(0);
    expect(haptic).toHaveBeenCalledTimes(1);
    expect(haptic).toHaveBeenCalledWith('selection');
    await fireEvent.press(screen.getByRole('button', { name: 'Stop 3 of 3: Hawa Mahal visit' }));
    expect(haptic).toHaveBeenCalledTimes(1);
  });

  it("brings a stop tapped in the list to the pager, swapping in that stop's day", async () => {
    await show();
    await fireEvent.press(within(screen.getByTestId('list')).getByRole('button', { name: /Check-in at Hotel Clarks Amer$/ }));
    expect(screen.getByRole('button', { name: 'Stop 1 of 1: Check-in at Hotel Clarks Amer' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Stop 1 of 3: Amber Fort' })).toBeNull();
  });

  it('shows a card tapped in the pager in the list, and the next stop from the bar in both', async () => {
    await show();
    await fireEvent.press(within(screen.getByTestId('pager')).getByRole('button', { name: /Hawa Mahal visit/ }));
    expect(mockScrollToIndex).toHaveBeenCalledWith(expect.objectContaining({ index: expect.any(Number) }));
    const row = mockScrollToIndex.mock.calls[0][0].index;
    mockScrollToIndex.mockClear();
    mockScrollToOffset.mockClear();
    await fireEvent.press(screen.getByRole('button', { name: 'Next stop: 13:00 · Lunch at the hotel' }));
    expect(mockScrollToIndex.mock.calls[0][0].index).toBe(row - 1);
    expect(mockScrollToOffset).toHaveBeenCalledTimes(1);
  });

  it.each([1, 1.3, 2])('keeps a place longer than its map card whole, with text at %sx on a narrow phone', async (fontScale) => {
    await atPhone({ fontScale, height: 800, width: 360 });
    mockTrip = { data: { ...DETAIL, plan: { ...DETAIL.plan!, content: PLAN.replace('Lunch at the hotel', 'Thiruvananthapuram temple') } }, savedAt: null, status: 'live' };
    await show();
    const { maxFontSizeMultiplier, style } = within(screen.getByTestId('pager')).getByText('Thiruvananthapuram temple').props;
    const { fontSize } = StyleSheet.flatten(style);
    // 8.668 ems as a browser draws it, in the 237 points a card has at the usual size, 245 in the low one.
    expect(8.668 * fontSize * Math.min(fontScale, maxFontSizeMultiplier)).toBeLessThanOrEqual(fontScale === 2 ? 245 : 237);
    expect(fontSize).toBeGreaterThanOrEqual(0.8 * customerTheme.type.section.fontSize);
  });

  it('at the largest text, gives the map card only the place and its time, clear of each other', async () => {
    await atPhone({ fontScale: 3.1 });
    await show();
    const pager = within(screen.getByTestId('pager'));
    const name = pager.getByText('Lunch at the hotel');
    expect(name.props).toMatchObject({ maxFontSizeMultiplier: 1, numberOfLines: 3 });
    // Kept to its box: a title is otherwise drawn unclipped, its next line over the day under it.
    expect(StyleSheet.flatten(name.props.style).overflow).toBe('hidden');
    expect(pager.getByText('Day 2 · 13:00')).toBeOnTheScreen();
    expect(pager.queryByText('Up next')).toBeNull();
    // The bar says when the next stop is, whole, and a screen reader hears where too.
    const next = screen.getByRole('button', { name: 'Next stop: 13:00 · Lunch at the hotel' });
    expect(within(next).getByText('13:00')).toBeOnTheScreen();
    expect(within(next).queryByText(/Lunch/)).toBeNull();
  });

  it.each([
    ['an iPhone at its largest text', { fontScale: 3.1, height: 874, width: 402 }, 106],
    ['a small iPhone at its largest text', { fontScale: 3.1, height: 812, width: 375 }, 94],
    ['an Android phone at its largest text', { fontScale: 2, height: 800, width: 360 }, 96],
    ['a short Android phone at its largest text', { fontScale: 2, height: 640, width: 360 }, 96],
  ])('leaves the list at least half the screen on %s', async (_name, phone, header) => {
    await atPhone(phone);
    // A name of three lines on the card, the most it takes.
    const long = PLAN.replace('Lunch at the hotel', 'Pahalgam through the saffron fields of Pampore and Avantipora on the way');
    mockTrip = { data: { ...DETAIL, plan: { ...DETAIL.plan!, content: long } }, savedAt: null, status: 'live' };
    await show();
    // The bar over the list, with the day, the next stop and the map.
    const over = (node: Drawn): Drawn | undefined => {
      const drawn = (node.children ?? []).filter((child): child is Drawn => typeof child !== 'string');
      return drawn.some((child) => child.props.testID === 'list') ? drawn[0] : drawn.map(over).find(Boolean);
    };
    const [bar] = layOut([{ drawn: over(screen.toJSON() as unknown as Drawn)!, fontScale: phone.fontScale, width: phone.width }]);
    expect(phone.height - header - bar!.box[3]).toBeGreaterThanOrEqual(phone.height / 2);
  });

  it('keeps the offline note in the bar', async () => {
    mockOffline = true;
    mockTrip = { data: DETAIL, savedAt: new Date(2026, 11, 7, 7, 12).getTime(), status: 'saved' };
    await show();
    expect(screen.getByText(/You’re offline/)).toBeOnTheScreen();
  });

  it("draws a specimen trip's plan from its seed, whatever the server says", async () => {
    mockRouteId = 'seed-kashmir';
    mockTrip = { data: undefined, savedAt: null, status: 'loading' };
    await show();
    expect(screen.getAllByText(/Srinagar|Shikara|Gulmarg|Pahalgam|Dal Lake/).length).toBeGreaterThan(0);
  });

  it('keeps its placeholder while the trip is on the way', async () => {
    mockTrip = { data: undefined, savedAt: null, status: 'loading' };
    await show();
    expect(screen.getByLabelText('Loading')).toBeOnTheScreen();
  });

  it('says so when nothing is saved for it offline', async () => {
    mockTrip = { data: undefined, savedAt: null, status: 'unavailable' };
    await show();
    expect(screen.queryByLabelText('Loading')).toBeNull();
    // On the first frame: the skeleton's 300 ms wait (R9) is for skeletons, never for an answer.
    expect(screen.getByText(/saved/)).toBeVisible();
  });

  it('says so when the trip is no longer shared', async () => {
    mockTrip = { data: null, savedAt: null, status: 'live' };
    await show();
    expect(screen.getByText('Close')).toBeOnTheScreen();
  });
});
