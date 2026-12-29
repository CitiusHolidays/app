import { createMemoryStore, LiveStore } from '@citius/data';

import TripFeedback from '@/app/trip/[id]/feedback';
import { seedDetail } from '@/specimens/seed';
import { ALWAYS_ONE_BACK, ONE_BACK, PHONES, phoneAt, pressBack, stepThrough } from '@/test/one-back';
import { renderWithTheme } from '@/test/render';

jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: () => true, push: jest.fn(), replace: jest.fn() },
  Stack: { Screen: () => null },
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
  useLocalSearchParams: () => ({ id: 'trip-1' }),
  useNavigation: () => ({ dispatch: jest.fn(), getState: () => ({ key: 'stack' }) }),
  usePreventRemove: () => undefined,
}));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/i18n/i18n', () => {
  const i18n = jest.requireActual('@/i18n/create-i18n').createI18n(jest.requireActual('@/i18n/languages').languageFor('en'));
  return { useI18n: () => i18n };
});
const seed = seedDetail('seed-bali', new Date(2026, 11, 9).getTime())!;
let mockDetail = { ...seed, feedback: { closesAt: null, state: 'open' as const } };
/** How far the trip has come: its line on Journeys, and its own answer. */
let mockTrip = { known: true, status: 'live' };
jest.mock('@/specimens/use-seeded-data', () => ({ useTripData: () => ({ offline: false, summary: mockTrip.known ? mockDetail.trip : undefined, trip: { data: mockTrip.status === 'live' ? mockDetail : undefined, savedAt: null, status: mockTrip.status } }) }));
const mockLive = new LiveStore(createMemoryStore());
jest.mock('@/lib/app-store', () => {
  const { useLiveValue } = jest.requireActual('@citius/data');
  return { useAppStore: () => ({ live: mockLive }), useStoredValue: (key: string, initial: unknown) => useLiveValue(mockLive, key, initial) };
});
jest.mock('expo-crypto', () => ({ randomUUID: () => 'id-1' }));
jest.mock('convex/react', () => ({ useMutation: () => jest.fn() }));
jest.mock('@/lib/network', () => ({ useOnline: () => true }));
jest.mock('@/lib/safe-log', () => ({ logEvent: jest.fn() }));
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ live: true, offline: false, online: true }) }));
jest.mock('@/specimens/use-specimen', () => ({ useSeed: () => 'off' }));
jest.mock('./photo-files', () => ({ deletePhoto: jest.fn(), keepPhoto: jest.fn(), photoUri: (name: string) => name }));
jest.mock('./photo-upload', () => ({ sendPhoto: jest.fn() }));
jest.mock('./pick-photos', () => ({ pickPhotos: jest.fn() }));

afterEach(async () => {
  jest.restoreAllMocks();
  mockTrip = { known: true, status: 'live' };
  await phoneAt();
});

it.each(PHONES)('has one way back on "How was the place?" at every point of its scroll: %j', async ({ fontScale, place, width }) => {
  await phoneAt(fontScale, width);
  mockDetail = { ...mockDetail, trip: { ...mockDetail.trip, destination: place } };
  expect(await stepThrough(() => <TripFeedback />, 'What went well', 420)).toEqual(ALWAYS_ONE_BACK);
}, 60_000);

it.each([
  ['loading, with its trip on Journeys', { known: true, status: 'loading' }],
  ['loading, from a link', { known: false, status: 'loading' }],
  ['with nothing saved', { known: false, status: 'unavailable' }],
])('has it before the page has its trip too: %s', async (_what, trip) => {
  await phoneAt(1, 402);
  mockTrip = trip;
  await renderWithTheme(<TripFeedback />);
  expect(await pressBack()).toEqual({ ...ONE_BACK, went: 1 });
});
