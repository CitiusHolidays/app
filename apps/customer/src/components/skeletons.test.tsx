import { act, render, screen } from '@testing-library/react-native';

import { customerTheme, motion, ThemeProvider } from '@citius/ui';

import Journeys from '@/app/(tabs)/index';
import Updates from '@/app/(tabs)/updates';

import { RailSkeleton } from './journeys/skeletons';
import { WINDOW_ART } from './journeys/window-art';

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: jest.fn() }));
jest.mock('@/lib/app-store', () => ({ useStoredValue: (_key: string, initial: unknown) => [initial, jest.fn(), true] }));
jest.mock('@/specimens/use-specimen', () => ({
  ...jest.requireActual('@/specimens/use-specimen'),
  useSeed: () => 'off',
}));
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
let mockTripsStatus = 'loading';
jest.mock('@/features/trips/use-trips', () => ({
  // A trip's detail: no trip asked for, nothing loading.
  useTrip: () => ({ data: undefined, savedAt: null, status: 'live' }),
  useTrips: () => ({ data: undefined, savedAt: null, status: mockTripsStatus }),
}));
jest.mock('@/features/trips/prefetch-cover', () => ({ prefetchCover: jest.fn() }));
jest.mock('@citius/core/clock', () => ({ ...jest.requireActual('@citius/core/clock'), useToday: () => Date.UTC(2026, 10, 9) }));
jest.mock('@/lib/use-pull-refresh', () => ({ usePullRefresh: () => ({ onRefresh: jest.fn(), refreshing: false }) }));

const withTheme = (node: React.ReactElement) => render(<ThemeProvider theme={customerTheme}>{node}</ThemeProvider>);

/** True when the element, or anything holding it, is drawn fully transparent. */
type Rendered = { parent: Rendered | null; props: { style?: unknown } };

function hiddenByAncestor(element: Rendered | null): boolean {
  for (let node = element; node; node = node.parent) {
    const style = [node.props.style].flat(Infinity) as ({ opacity?: number } | null | undefined)[];
    if (style.some((entry) => entry?.opacity === 0)) return true;
  }
  return false;
}

describe('loading placeholders', () => {
  beforeEach(() => {
    mockTripsStatus = 'loading';
  });

  it('says nothing is saved yet instead of shimmering forever when offline with no saved trips', async () => {
    mockTripsStatus = 'unavailable';
    await withTheme(<Journeys />);
    expect(screen.queryByLabelText('Loading')).toBeNull();
    expect(screen.getByText(/isn’t saved on this phone yet/)).toBeOnTheScreen();
  });

  it('Journeys shows its placeholder while trips load, not an empty screen', async () => {
    await withTheme(<Journeys />);
    const placeholder = screen.getByLabelText('Loading');
    expect(placeholder).toBeOnTheScreen();
    expect(hiddenByAncestor(placeholder)).toBe(false);
  });

  it('Journeys keeps its date and title while trips load', async () => {
    await withTheme(<Journeys />);
    expect(screen.getByRole('header', { name: /Journeys/ })).toBeOnTheScreen();
  });

  it('draws the loading rail as the day windows, shut, in light mode, not the night ones', async () => {
    await withTheme(<RailSkeleton label="Loading" />);
    const fills: ({ backgroundColor?: string } | null | undefined)[] = [];
    for (let node = screen.getByTestId('rail-skeleton') as Rendered | null; node; node = node.parent) fills.push(...([node.props.style].flat(Infinity) as typeof fills));
    const drawn = screen.getAllByTestId('window-large', { includeHiddenElements: true }).map((picture) => picture.props.source);
    expect(new Set(drawn)).toEqual(new Set([WINDOW_ART.light.large.back, WINDOW_ART.light.large.shade, WINDOW_ART.light.large.frame.shut]));
    expect(fills.some((style) => style?.backgroundColor === customerTheme.color.navy)).toBe(false);
  });

  it('Updates shows its placeholder while trips load, not an empty screen, once 300 ms have passed (R9)', async () => {
    jest.useFakeTimers();
    try {
      await withTheme(<Updates />);
      const placeholder = screen.getByLabelText('Loading');
      expect(placeholder).toBeOnTheScreen();
      // A load that answers inside 300 ms never flashes the placeholder.
      expect(hiddenByAncestor(placeholder)).toBe(true);
      await act(() => jest.advanceTimersByTime(motion.showAfter));
      expect(hiddenByAncestor(screen.getByLabelText('Loading'))).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('the rail placeholder reads as one loading element, not a pile of empty lines', async () => {
    await withTheme(<RailSkeleton label="Loading" />);
    expect(screen.getAllByLabelText('Loading')).toHaveLength(1);
    // The sizing lines inside the bars are hidden from screen readers.
    expect(screen.queryAllByText(' ')).toHaveLength(0);
  });
});
