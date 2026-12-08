import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { customerTheme, ThemeProvider } from '@citius/ui';

import Journeys from '@/app/(tabs)/index';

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
const mockLaunch = { shown: false };
jest.mock('@/components/launch-curtain', () => ({ useLaunchShown: () => mockLaunch.shown }));
// The suite's stand-in Reanimated (jest.setup.ts), watched for the delays each part starts with.
const reanimated = jest.requireMock<{ withDelay: (delay: number, animation: unknown) => unknown }>('react-native-reanimated');
const withDelay = jest.spyOn(reanimated, 'withDelay');
const delays = () => withDelay.mock.calls.map(([delay]) => delay);

const theme = (node: React.ReactElement) => <ThemeProvider theme={customerTheme}>{node}</ThemeProvider>;
const PARTS = ['empty-mark', 'empty-ring-inner', 'empty-ring-outer'];
const opacity = (testID: string) => (StyleSheet.flatten(screen.getByTestId(testID, { includeHiddenElements: true }).props.style) as { opacity?: number }).opacity;

describe('Journeys with no trips', () => {
  beforeEach(() => {
    mockLaunch.shown = false;
    withDelay.mockClear();
  });

  it('holds the mark and its rings while the launch screen covers a cold start, then staggers them in (CH6)', async () => {
    const view = await render(theme(<Journeys />));
    expect(screen.getByText('No trips yet')).toBeOnTheScreen();
    // Under the launch screen: nothing has started, so nothing plays out of sight.
    expect(PARTS.map(opacity)).toEqual([0, 0, 0]);
    expect(delays()).toEqual([]);

    mockLaunch.shown = true;
    await view.rerender(theme(<Journeys />));
    // The mark leads; the inner ring follows 40 ms behind it and the outer one 70 ms (not uniform).
    expect(delays()).toEqual([0, 40, 70]);
    await view.rerender(theme(<Journeys />));
    expect(PARTS.map(opacity)).toEqual([1, 1, 1]);
  });
});
