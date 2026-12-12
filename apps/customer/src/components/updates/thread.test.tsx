import { act, fireEvent, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import Updates from '@/app/(tabs)/updates';
import TripUpdates from '@/app/trip/[id]/updates';
import { createI18n } from '@/i18n/create-i18n';
import { languageFor } from '@/i18n/languages';
import { seedDetail } from '@/specimens/seed';
import { renderWithTheme } from '@/test/render';

import { ThreadSkeleton, UpdateMessage } from './thread';

const NOW = new Date(2026, 11, 9, 12).getTime();
let mockTripStatus: 'live' | 'loading' | 'saved' = 'live';
// Trips as the server sends them (seed data under plain ids, so the specimen path stays out of the way).
let mockRouteId = 'kashmir';
let mockAnnouncements: { authorName: string; body: string; id: string; sharedAt: number }[] | null = null;

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
  Stack: { Screen: () => null },
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({ id: mockRouteId }),
}));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/lib/use-pull-refresh', () => ({ usePullRefresh: () => ({ onRefresh: jest.fn(), refreshing: false }) }));
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const i18n = createI18n(languageFor('en'));
  return { useI18n: () => i18n };
});
// No specimen seed is picked: only a `seed-` trip id draws seeded data.
jest.mock('@/specimens/use-specimen', () => ({ useSeed: () => 'off' }));
jest.mock('@/lib/app-store', () => ({ useStoredValue: (_key: string, fallback: unknown) => [fallback, jest.fn()] }));
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ live: true, offline: false }) }));
jest.mock('@/features/trips/use-trips', () => {
  const seed = jest.requireActual('@/specimens/seed');
  const now = new Date(2026, 11, 9, 12).getTime();
  return {
    useTrip: (id: string) => {
      if (mockTripStatus === 'loading') return { data: undefined, savedAt: null, status: 'loading' };
      const detail = seed.seedDetail(`seed-${id}`, now);
      return { data: mockAnnouncements ? { ...detail, announcements: mockAnnouncements } : detail, savedAt: null, status: mockTripStatus };
    },
    useTrips: () => ({
      data: seed.seedTrips('trips', now).map((trip: { tripId: string }) => ({ ...trip, tripId: trip.tripId.replace('seed-', '') })),
      savedAt: null,
      status: 'live',
    }),
  };
});
jest.mock('@citius/core/clock', () => ({
  ...jest.requireActual('@citius/core/clock'),
  useClock: (_unit: string, read: (now: number) => unknown) => read(new Date(2026, 11, 9, 12).getTime()),
  useToday: () => new Date(2026, 11, 9).getTime(),
}));

const many = Array.from({ length: 8 }, (_, index) => ({
  authorName: index % 2 ? 'Citius Holidays' : 'Rahul Mehta',
  body: `Message ${8 - index}`,
  id: `m${8 - index}`,
  sharedAt: NOW - index * 86_400_000,
}));

beforeEach(() => {
  mockRouteId = 'kashmir';
  mockTripStatus = 'live';
  mockAnnouncements = null;
  mockPush.mockClear();
});

describe('a message in the thread', () => {
  const announcement = { authorName: 'Rahul Mehta', body: 'Coach at 08:30.', id: 'a', sharedAt: NOW - 5 * 60_000 };

  const when = createI18n(languageFor('en')!).moment(announcement.sharedAt, NOW);

  it('names the sender above the first of a run and gives the time under the last', async () => {
    await renderWithTheme(<UpdateMessage message={{ announcement, first: true, last: true }} />);
    expect(screen.getByLabelText(`Coach at 08:30. From Rahul Mehta · ${when}`)).toBeOnTheScreen();
    expect(screen.getByText('Rahul Mehta')).toBeOnTheScreen();
    expect(screen.getByText(when)).toBeOnTheScreen();
  });

  it('inside a run, still says who and when to a screen reader, without repeating them on screen', async () => {
    await renderWithTheme(<UpdateMessage message={{ announcement, first: false, last: false }} />);
    expect(screen.getByLabelText(`Coach at 08:30. From Rahul Mehta · ${when}`)).toBeOnTheScreen();
    expect(screen.queryByText('Rahul Mehta')).toBeNull();
    expect(screen.queryByText(when)).toBeNull();
  });

  it('reads a message with no full stop of its own as a sentence too (N2)', async () => {
    await renderWithTheme(<UpdateMessage message={{ announcement: { ...announcement, body: 'Coach at 08:30' }, first: true, last: true }} />);
    expect(screen.getByLabelText(`Coach at 08:30. From Rahul Mehta · ${when}`)).toBeOnTheScreen();
  });

  it('at a large text size, puts the avatar beside the name and gives the words the full width ("Wednes/day")', async () => {
    const window = Dimensions.get('window');
    await act(async () => Dimensions.set({ screen: { ...window, fontScale: 3.1 }, window: { ...window, fontScale: 3.1 } }));
    try {
      await renderWithTheme(<UpdateMessage message={{ announcement, first: true, last: true }} />);
      const name = screen.getByText('Rahul Mehta');
      expect(name.props.numberOfLines).toBeUndefined();
      expect(screen.getByText('RM', { includeHiddenElements: true })).toBeOnTheScreen();
      let bubble = screen.getByText('Coach at 08:30.').parent;
      while (bubble && StyleSheet.flatten(bubble.props.style)?.borderTopRightRadius === undefined) bubble = bubble.parent;
      expect(StyleSheet.flatten(bubble?.props.style).maxWidth).toBe('100%');
      expect(StyleSheet.flatten(screen.getByText(when).props.style)?.paddingLeft).toBeUndefined();
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });

  it('its placeholder reads as one loading element', async () => {
    await renderWithTheme(<ThreadSkeleton label="Loading" />);
    expect(screen.getAllByLabelText('Loading')).toHaveLength(1);
  });
});

describe("a trip's updates, on the Updates pattern", () => {
  it('draws every message in the thread', async () => {
    await renderWithTheme(<TripUpdates />);
    for (const { body } of seedDetail('seed-kashmir', NOW)!.announcements) expect(screen.getByText(body)).toBeOnTheScreen();
  });

  it("draws a specimen trip's messages from its seed, whatever the server says", async () => {
    mockRouteId = 'seed-kashmir';
    mockTripStatus = 'loading';
    await renderWithTheme(<TripUpdates />);
    expect(screen.getByText(/Coach leaves the hotel at 08:30 sharp tomorrow/)).toBeOnTheScreen();
  });

  it('shows the thread placeholder while the trip loads', async () => {
    mockTripStatus = 'loading';
    await renderWithTheme(<TripUpdates />);
    expect(screen.getByLabelText('Loading')).toBeOnTheScreen();
  });

  it('shows the same quiet state as the Updates tab when nothing has been sent', async () => {
    mockAnnouncements = [];
    await renderWithTheme(<TripUpdates />);
    expect(screen.getByLabelText('No updates yet. Messages from your tour manager appear here.')).toBeOnTheScreen();
  });
});

describe('the Updates tab', () => {
  it('shows each trip’s latest messages as the same thread, and See all opens the rest', async () => {
    mockAnnouncements = many;
    await renderWithTheme(<Updates />);
    // The newest five, oldest of them first.
    expect(screen.getAllByText(/^Message \d$/).map((node) => node.props.children)).toEqual(
      expect.arrayContaining(['Message 4', 'Message 5', 'Message 6', 'Message 7', 'Message 8'])
    );
    expect(screen.queryByText('Message 3')).toBeNull();
    const firstTrip = screen.getAllByText(/^Message \d$/).slice(0, 5).map((node) => node.props.children);
    expect(firstTrip).toEqual(['Message 4', 'Message 5', 'Message 6', 'Message 7', 'Message 8']);
    fireEvent.press(screen.getAllByText('See all')[0]!);
    expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/trip/[id]/updates' }));
  });

  it('a trip with no messages gets the quiet state', async () => {
    mockAnnouncements = [];
    await renderWithTheme(<Updates />);
    expect(screen.getAllByLabelText('No updates yet. Messages from your tour manager appear here.').length).toBeGreaterThan(0);
  });
});
