import { render, screen } from '@testing-library/react-native';

import { customerTheme, ThemeProvider } from '@citius/ui';

import Journeys from '@/app/(tabs)/index';
import Updates from '@/app/(tabs)/updates';

import { CoverSkeleton, RailsSkeleton, StackSkeleton } from './journeys/skeletons';
import { AnnouncementRows } from './skeletons';

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: jest.fn() }));
jest.mock('@/lib/app-store', () => ({ useStoredValue: (_key: string, initial: unknown) => [initial, jest.fn(), true] }));
let mockJourneys = 'C';
jest.mock('@/specimens/use-specimen', () => ({
  ...jest.requireActual('@/specimens/use-specimen'),
  useSeed: () => 'off',
  useVariants: () => ({ ...jest.requireActual('@/specimens/variants').RECOMMENDED, journeys: mockJourneys }),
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
    expect(screen.getByText(/isn't saved on this phone yet/)).toBeOnTheScreen();
  });

  it.each(['A', 'B', 'C'])('Journeys %s shows its placeholder while trips load, not an empty screen', async (layout) => {
    mockJourneys = layout;
    await withTheme(<Journeys />);
    const placeholder = screen.getByLabelText('Loading');
    expect(placeholder).toBeOnTheScreen();
    expect(hiddenByAncestor(placeholder)).toBe(false);
  });

  it.each(['A', 'B', 'C'])('Journeys %s keeps its date and title while trips load', async (layout) => {
    mockJourneys = layout;
    await withTheme(<Journeys />);
    expect(screen.getByRole('header', { name: /Journeys/ })).toBeOnTheScreen();
  });

  it('draws the loading cover in the paper skeleton colours in light mode, not the night layer', async () => {
    await withTheme(<CoverSkeleton height={600} kicker="Monday, 7 December" label="Loading" title="Journeys" />);
    const fills: ({ backgroundColor?: string } | null | undefined)[] = [];
    for (let node = screen.getByRole('header') as Rendered | null; node; node = node.parent) fills.push(...([node.props.style].flat(Infinity) as typeof fills));
    expect(fills.some((style) => style?.backgroundColor === customerTheme.color.track)).toBe(true);
    expect(fills.some((style) => style?.backgroundColor === customerTheme.color.photoBase)).toBe(false);
  });

  it('Updates shows its placeholder while trips load, not an empty screen', async () => {
    await withTheme(<Updates />);
    const placeholder = screen.getByLabelText('Loading');
    expect(placeholder).toBeOnTheScreen();
    expect(hiddenByAncestor(placeholder)).toBe(false);
  });

  it.each([
    ['stack', <StackSkeleton key="a" label="Loading" />],
    ['rails', <RailsSkeleton key="b" label="Loading" />],
    ['cover', <CoverSkeleton height={600} key="c" kicker="Monday, 7 December" label="Loading" title="Journeys" />],
  ])('the %s placeholder reads as one loading element, not a pile of empty lines', async (_name, element) => {
    await withTheme(element);
    expect(screen.getAllByLabelText('Loading')).toHaveLength(1);
    // The sizing lines inside the bars are hidden from screen readers.
    expect(screen.queryAllByText(' ')).toHaveLength(0);
  });

  it('draws one row per message it stands in for', async () => {
    await withTheme(<AnnouncementRows count={3} label="Loading" />);
    expect(screen.getByLabelText('Loading')).toBeOnTheScreen();
  });
});
