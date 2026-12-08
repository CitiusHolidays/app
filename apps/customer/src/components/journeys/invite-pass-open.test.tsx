import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { customerTheme, ThemeProvider } from '@citius/ui';

import Journeys from '@/app/(tabs)/index';

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: jest.fn() }));
let mockStoredInvite: string | null = null;
jest.mock('@/lib/app-store', () => ({
  useStoredValue: (key: string, initial: unknown) => [key === jest.requireActual('@/lib/store-keys').PENDING_INVITE_KEY ? mockStoredInvite : initial, jest.fn(), true],
}));
let mockSeed = 'off';
jest.mock('@/specimens/use-specimen', () => ({
  ...jest.requireActual('@/specimens/use-specimen'),
  useSeed: () => mockSeed,
  useVariants: () => jest.requireActual('@/specimens/variants').RECOMMENDED,
}));
jest.mock('@/i18n/i18n', () => {
  const i18n = jest.requireActual('@/i18n/create-i18n').createI18n(jest.requireActual('@/i18n/languages').languageFor('en'));
  return { useI18n: () => i18n };
});
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }) }));
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ gate: { kind: 'signedIn', offline: false }, live: true, offline: false }) }));
jest.mock('@/features/trips/use-trips', () => ({
  useTrip: () => ({ data: undefined, savedAt: null, status: 'loading' }),
  useTrips: () => ({ data: [], savedAt: null, status: 'live' }),
}));
jest.mock('@/features/trips/prefetch-cover', () => ({ prefetchCover: jest.fn() }));
jest.mock('@citius/core/clock', () => ({ ...jest.requireActual('@citius/core/clock'), useToday: () => Date.UTC(2026, 11, 7) }));
jest.mock('@/lib/use-pull-refresh', () => ({ usePullRefresh: () => ({ onRefresh: jest.fn(), refreshing: false }) }));

const withTheme = (node: React.ReactElement) => render(<ThemeProvider theme={customerTheme}>{node}</ThemeProvider>);

describe('the invite pass on Journeys', () => {
  beforeEach(() => {
    jest.mocked(router.push).mockClear();
    mockSeed = 'off';
    mockStoredInvite = null;
  });

  it('opens the waiting invite itself, by its token, when one is stored', async () => {
    mockStoredInvite = 'tok-123';
    await withTheme(<Journeys />);
    fireEvent.press(screen.getByRole('button', { name: 'Open the invite' }));
    expect(router.push).toHaveBeenCalledWith({ params: { token: 'tok-123' }, pathname: '/invite' });
  });

  it('opens the paste screen for the seeded pass, which has no token', async () => {
    mockSeed = 'invite';
    await withTheme(<Journeys />);
    fireEvent.press(screen.getByRole('button', { name: 'Open the invite' }));
    expect(router.push).toHaveBeenCalledWith('/invite-entry');
  });
});
