import { render, screen } from '@testing-library/react-native';

import { type AppTheme, customerDarkTheme, customerTheme, ThemeProvider } from '@citius/ui';

import Journeys from '@/app/(tabs)/index';
import { WINDOW_ART } from '@/components/journeys/window-art';

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: jest.fn() }));
jest.mock('@/lib/app-store', () => ({ useStoredValue: (_key: string, initial: unknown) => [initial, jest.fn(), true] }));
jest.mock('@/specimens/use-specimen', () => ({ ...jest.requireActual('@/specimens/use-specimen'), useSeed: () => 'off' }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }) }));
jest.mock('@/i18n/i18n', () => {
  const { en } = jest.requireActual('@/i18n/locales/en');
  const t = (key: string, vars: Record<string, string> = {}) =>
    (en[key] as string).replace(/\{(\w+)\}/g, (_match: string, name: string) => vars[name] ?? '');
  return { useI18n: () => ({ language: { code: 'en', intl: 'en-IN' }, t }) };
});
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ gate: { kind: 'signedIn', offline: false }, live: true, offline: false }) }));
// A traveller with no trips, answered live.
jest.mock('@/features/trips/use-trips', () => ({
  useTrip: () => ({ data: undefined, savedAt: null, status: 'live' }),
  useTrips: () => ({ data: [], savedAt: null, status: 'live' }),
}));
jest.mock('@/features/trips/prefetch-cover', () => ({ prefetchCover: jest.fn() }));
jest.mock('@citius/core/clock', () => ({ ...jest.requireActual('@citius/core/clock'), useToday: () => Date.UTC(2026, 10, 9) }));
jest.mock('@/lib/use-pull-refresh', () => ({ usePullRefresh: () => ({ onRefresh: jest.fn(), refreshing: false }) }));

const withTheme = (theme: AppTheme) => <ThemeProvider theme={theme}><Journeys /></ThemeProvider>;
const hidden = { includeHiddenElements: true };
const sources = () => screen.getAllByTestId('window-large', hidden).map((picture) => picture.props.source);

describe('Journeys with no trips', () => {
  it('is a real window with its shade shut, and says how a trip gets here', async () => {
    await render(withTheme(customerTheme));
    expect(screen.getByRole('header', { name: 'No trips yet' })).toBeOnTheScreen();
    expect(screen.getByText(/open the invite link on this phone/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'I have an invite link' })).toBeOnTheScreen();
    // The window and the wall beside it, both shut; nothing behind either.
    expect(sources().filter((source) => source === WINDOW_ART.light.large.frame.shut)).toHaveLength(2);
    expect(screen.queryByTestId('drawn-sky', hidden)).toBeNull();
  });

  it('is drawn from the night pictures at night', async () => {
    await render(withTheme(customerDarkTheme));
    expect(new Set(sources())).toEqual(new Set([WINDOW_ART.dark.large.back, WINDOW_ART.dark.large.shade, WINDOW_ART.dark.large.frame.shut]));
  });
});
