import { render, screen } from '@testing-library/react-native';

import { customerTheme, ThemeProvider } from '@citius/ui';

import TripScreen from '@/app/trip/[id]/index';
const mockAddListener = jest.fn(() => () => undefined);

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn() },
  Stack: { Screen: () => null },
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({ id: 'seed-kashmir' }),
  useNavigation: () => ({ addListener: mockAddListener }),
}));
// The real module (its Jest setup mocks the native side) for the kit's press gestures; the drag-back pan is stubbed.
jest.mock('react-native-gesture-handler', () => ({
  ...jest.requireActual('react-native-gesture-handler'),
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
  GestureStateManager: { activate: jest.fn(), fail: jest.fn() },
  usePanGesture: () => ({}),
}));
jest.mock('@/lib/haptic', () => ({ haptic: jest.fn() }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
// The children's consent card writes to the server; its own tests cover it.
jest.mock('@/components/family-card', () => ({ FamilyCard: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }) }));
// The real English strings and formatters.
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const i18n = createI18n(languageFor('en'));
  return { useI18n: () => i18n };
});
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ gate: { kind: 'signedIn', offline: false }, live: true, offline: false }) }));
jest.mock('@/features/trips/use-trips', () => ({
  useTrip: () => ({ data: undefined, savedAt: null, status: 'loading' }),
  useTrips: () => ({ data: undefined, savedAt: null, status: 'loading' }),
}));
jest.mock('@/specimens/use-specimen', () => ({ useSeed: () => 'trips' }));
jest.mock('@citius/core/clock', () => ({ ...jest.requireActual('@citius/core/clock'), useToday: () => new Date(2026, 10, 9).getTime() }));

const show = () =>
  render(
    <ThemeProvider theme={customerTheme}>
      <TripScreen />
    </ThemeProvider>
  );

describe('the trip screen', () => {
  it('draws the destination as the header from the seed', async () => {
    await show();
    expect(screen.getAllByText('Kashmir').length).toBeGreaterThan(0);
    expect(screen.getByRole('header', { name: /Kashmir/ })).toBeOnTheScreen();
  });

  it('leads the sheet with today while the trip is under way, then the facts and the plan', async () => {
    await show();
    expect(screen.getAllByText('Today').length).toBeGreaterThan(0);
    expect(screen.getByText('Nights')).toBeOnTheScreen();
    expect(screen.getByText('Full plan')).toBeOnTheScreen();
  });

  it('floats Call, Plan, Updates and Email in the tray', async () => {
    await show();
    for (const label of ['Call', 'Plan', 'Updates', 'Email']) expect(screen.getByRole('button', { name: label })).toBeOnTheScreen();
  });

  it('listens for the way back on iOS, to fly the card home', async () => {
    mockAddListener.mockClear();
    await show();
    expect(mockAddListener).toHaveBeenCalledWith('transitionStart', expect.any(Function));
  });
});
