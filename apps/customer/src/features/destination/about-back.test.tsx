import type { TripDetail } from '@citius/backend/customer';

import { screen } from '@testing-library/react-native';

import AboutPlaceScreen from '@/app/trip/[id]/about';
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
const seed = seedDetail('seed-japan', new Date(2026, 11, 8, 12).getTime())!;
const named = (place: string) => ({ data: { ...seed, destinationInfo: { ...seed.destinationInfo!, title: place }, trip: { ...seed.trip, destination: place } }, status: 'live' });
let mockTrip: { data: TripDetail | null | undefined; status: string };
jest.mock('@/specimens/use-seeded-data', () => ({ useTripData: () => ({ offline: false, summary: mockTrip.data?.trip, trip: { ...mockTrip, savedAt: null } }) }));

afterEach(async () => {
  jest.restoreAllMocks();
  await phoneAt();
});

it.each(PHONES)('has one way back on "About the place" at every point of its scroll: %j', async ({ fontScale, place, width }) => {
  await phoneAt(fontScale, width);
  mockTrip = named(place);
  expect(await stepThrough(() => <AboutPlaceScreen />, seed.destinationInfo!.intro, 420)).toEqual(ALWAYS_ONE_BACK);
}, 60_000);

it.each([
  ['loading', undefined, 'loading'],
  ['with nothing saved', undefined, 'unavailable'],
] as const)('has it before the page has its trip too: %s', async (_what, data, status) => {
  await phoneAt(1, 402);
  mockTrip = { data, status };
  await renderWithTheme(<AboutPlaceScreen />);
  expect(await pressBack()).toEqual({ ...ONE_BACK, went: 1 });
});

it('has only Close for a trip that cannot be seen, as the other pages have', async () => {
  mockTrip = { data: null, status: 'live' };
  await renderWithTheme(<AboutPlaceScreen />);
  expect(screen.getAllByRole('button').map(({ props }) => props.accessibilityLabel)).toEqual(['Close']);
});
