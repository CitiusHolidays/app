import type { TripDetail } from '@citius/backend/customer';
import { customerTheme, ThemeProvider } from '@citius/ui';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import PlanScreen from '@/app/trip/[id]/plan';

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

jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, useLocalSearchParams: () => ({ id: 'trip-1' }) }));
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
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ offline: mockOffline }) }));
jest.mock('@/features/trips/use-trips', () => ({ useTrip: () => mockTrip }));
// Jest lays nothing out, so the virtualised list would mount a row or two: every row here, in order.
jest.mock('@/components/journeys/animated-list', () => {
  const { View } = jest.requireActual('react-native');
  return {
    AnimatedFlashList: ({ ListHeaderComponent, data, keyExtractor, renderItem }: any) => (
      <View>
        {ListHeaderComponent}
        {data.map((item: unknown, index: number) => (
          <View key={keyExtractor(item)}>{renderItem({ index, item })}</View>
        ))}
      </View>
    ),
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

const show = () =>
  render(
    <ThemeProvider theme={customerTheme}>
      <PlanScreen />
    </ThemeProvider>
  );

beforeEach(() => {
  mockTrip = { data: DETAIL, savedAt: null, status: 'live' };
  mockOffline = false;
});

describe('the day plan', () => {
  it("names today and the next stop in the bar, and leads today's stops with the one now and the next", async () => {
    await show();
    expect(screen.getAllByText(/^Day 2 · /)).toHaveLength(2);
    expect(screen.getByRole('header', { name: /^Day 2 · / })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Next stop: 13:00 · Lunch at the hotel' })).toBeOnTheScreen();
    // 08:30 Amber Fort has begun and 13:00 lunch has not: the fort is now, lunch is up next.
    expect(screen.getByText('Now')).toBeOnTheScreen();
    expect(screen.getByText('Up next')).toBeOnTheScreen();
    expect(screen.getByText('Amber Fort')).toBeOnTheScreen();
    expect(screen.getByText('elephant ride optional')).toBeOnTheScreen();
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
    expect(screen.getByText('Dealers conference at the hotel ballroom')).toBeOnTheScreen();
    expect(screen.getByText('09:30–13:00')).toBeOnTheScreen();
    expect(screen.getByText('Now')).toBeOnTheScreen();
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

  it('keeps the offline note in the bar', async () => {
    mockOffline = true;
    mockTrip = { data: DETAIL, savedAt: new Date(2026, 11, 7, 7, 12).getTime(), status: 'saved' };
    await show();
    expect(screen.getByText(/You're offline/)).toBeOnTheScreen();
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
    expect(screen.getByText(/saved/)).toBeOnTheScreen();
  });

  it('says so when the trip is no longer shared', async () => {
    mockTrip = { data: null, savedAt: null, status: 'live' };
    await show();
    expect(screen.getByText('Close')).toBeOnTheScreen();
  });
});
