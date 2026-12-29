import { Dimensions } from 'react-native';

import TripScreen from '@/app/trip/[id]/index';
import { seedDetail } from '@/specimens/seed';
import { ALWAYS_ONE_BACK, PHONES, phoneAt, stepThrough } from '@/test/one-back';

import { heroHeight } from './hero-size';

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
const seed = seedDetail('seed-kashmir', new Date(2026, 11, 11).getTime())!;
let mockDetail = seed;
jest.mock('@/specimens/use-seeded-data', () => ({ useTripData: () => ({ offline: false, summary: mockDetail.trip, trip: { data: mockDetail, savedAt: null, status: 'live' } }) }));
jest.mock('react-native-gesture-handler', () => ({
  ...jest.requireActual('react-native-gesture-handler'),
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
  usePanGesture: () => ({}),
}));
// What stands on the sheet and over its foot has its own tests.
jest.mock('./sheet', () => ({ TripSheet: () => null }));
jest.mock('./actions', () => ({ ActionTray: () => null }));

afterEach(async () => {
  jest.restoreAllMocks();
  await phoneAt();
});

it.each(PHONES)('has one way back on the trip page at every point of its scroll: %j', async ({ fontScale, place, width }) => {
  await phoneAt(fontScale, width);
  mockDetail = { ...mockDetail, trip: { ...mockDetail.trip, destination: place } };
  expect(await stepThrough(() => <TripScreen />, place, heroHeight(Dimensions.get('window').height) + 100)).toEqual(ALWAYS_ONE_BACK);
}, 60_000);
