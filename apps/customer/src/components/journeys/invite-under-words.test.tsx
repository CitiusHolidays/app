import { fireEvent, render, screen } from '@testing-library/react-native';
import { Dimensions, Platform, StyleSheet, View } from 'react-native';

import { customerTheme, TAB_BAR_CLEARANCE, ThemeProvider } from '@citius/ui';

import Journeys from '@/app/(tabs)/index';
import { windowSizes } from '@/components/journeys/sizes';

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: jest.fn() }));
jest.mock('@/lib/app-store', () => ({ useStoredValue: (_key: string, initial: unknown) => [initial, jest.fn(), true] }));
jest.mock('@/specimens/use-specimen', () => ({
  ...jest.requireActual('@/specimens/use-specimen'),
  useSeed: () => 'invite',
}));
jest.mock('@/i18n/i18n', () => {
  const i18n = jest.requireActual('@/i18n/create-i18n').createI18n(jest.requireActual('@/i18n/languages').languageFor('en'));
  return { useI18n: () => i18n };
});
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
let mockInsets = { bottom: 0, left: 0, right: 0, top: 0 };
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => mockInsets }));
jest.mock('@/features/session/session', () => ({ useCustomerSession: () => ({ gate: { kind: 'signedIn', offline: false }, live: true, offline: false }) }));
jest.mock('@/features/trips/use-trips', () => ({
  useTrip: () => ({ data: undefined, savedAt: null, status: 'loading' }),
  useTrips: () => ({ data: [], savedAt: null, status: 'live' }),
}));
jest.mock('@/features/trips/prefetch-cover', () => ({ prefetchCover: jest.fn() }));
jest.mock('@citius/core/clock', () => ({ ...jest.requireActual('@citius/core/clock'), useToday: () => Date.UTC(2026, 11, 7) }));
jest.mock('@/lib/use-pull-refresh', () => ({ usePullRefresh: () => ({ onRefresh: jest.fn(), refreshing: false }) }));

const journeys = () => (
  <ThemeProvider theme={customerTheme}>
    <Journeys />
  </ThemeProvider>
);
const hidden = { includeHiddenElements: true };
/** Each trip's words as the phone lays them out: one line for all but Japan, whose full name takes two. */
const TALL = { japan: 97, kashmir: 58, rishikesh: 58, santorini: 58 };
const laidOut = async () => {
  for (const [trip, height] of Object.entries(TALL)) await fireEvent(screen.getByTestId(`words-seed-${trip}`, hidden), 'layout', { nativeEvent: { layout: { height } } });
};
const card = () => StyleSheet.flatten(screen.getByTestId('under-row', hidden).props.style) as { opacity?: number; transform?: { translateY: number }[] };
const cardMoved = () => card().transform?.[0]?.translateY;
// The mocked host view lacks this one of the phone's; every view on the screen shares it.
const nativeView = (View as unknown as { prototype: { getBoundingClientRect?: () => { height: number } } }).prototype;
const reanimated = jest.requireMock<{ useAnimatedScrollHandler: (read: (event: unknown) => void) => unknown }>('react-native-reanimated');

// The phone the pictures were drawn at, at its normal text size.
const own = { screen: Dimensions.get('screen'), window: Dimensions.get('window') };
const phone = { fontScale: 1, height: 874, scale: 3, width: 402 };
beforeAll(() => Dimensions.set({ screen: phone, window: phone }));
afterAll(() => Dimensions.set(own));

describe('a waiting invite beside trips', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    delete nativeView.getBoundingClientRect;
  });

  it("stands under the front trip's own words, clear of the today bar, however tall a later trip makes the row", async () => {
    await render(journeys());
    await laidOut();
    expect(cardMoved()).toBe(-39);
  });

  it('is in its place in the first frame, from heights read before the phone reports any', async () => {
    nativeView.getBoundingClientRect = function (this: { props?: { testID?: string } }) {
      const trip = this.props?.testID?.replace('words-seed-', '') as keyof typeof TALL;
      return { height: TALL[trip] ?? 0 };
    };
    await render(journeys());
    expect(card()).toEqual({ transform: [{ translateY: -39 }] });
    // What the phone lays out wins over what was read.
    await fireEvent(screen.getByTestId('words-seed-japan', hidden), 'layout', { nativeEvent: { layout: { height: 98 } } });
    expect(cardMoved()).toBe(-40);
  });

  it('is not drawn in a place it would leave, while no height is known', async () => {
    await render(journeys());
    expect(card()).toEqual({ opacity: 0 });
  });

  it('goes down with the row to a trip with a taller name, and up again', async () => {
    jest.spyOn(reanimated, 'useAnimatedScrollHandler').mockImplementation((read) => ({ nativeEvent }: { nativeEvent: unknown }) => read(nativeEvent));
    const view = await render(journeys());
    await laidOut();
    const { pitch } = windowSizes({ ...Dimensions.get('window'), large: false });
    const places = [];
    for (const at of [0, 0.5, 1, 1.5, 2, 0]) {
      await fireEvent(screen.getByTestId('rail-list'), 'scroll', { nativeEvent: { contentOffset: { x: at * pitch, y: 0 }, contentSize: { height: 600, width: 4 * pitch }, layoutMeasurement: { height: 600, width: 402 } } });
      await view.rerender(journeys());
      places.push(Math.round(cardMoved()! * 10) / 10 + 0);
    }
    expect(places).toEqual([-39, -19.5, 0, -19.5, -39, -39]);
  });

  it('stays where it was on Android, which has no such bar', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await render(journeys());
    await laidOut();
    expect(screen.queryByTestId('under-row', hidden)).toBeNull();
    expect(screen.getByRole('button', { name: 'Open the invite' })).toBeOnTheScreen();
  });

  // The safe area under the page: the tab bar alone, or with the today bar over it (iOS counts both).
  it.each([
    ['a phone with a home indicator', 83, 21 + 62 + 8 + 48],
    ['a phone with a home button', 62, 62 + 8 + 48],
  ])('leaves room to scroll the end of the page clear of both bars on %s, even if only the tab bar is counted', async (_phone, bottom, bars) => {
    for (const counted of [bottom, bars]) {
      mockInsets = { bottom: counted, left: 0, right: 0, top: 0 };
      const view = await render(journeys());
      const foot = view.container.queryAll((node) => StyleSheet.flatten(node.props.style)?.height === counted + TAB_BAR_CLEARANCE);
      expect(foot).toHaveLength(1);
      expect(counted + TAB_BAR_CLEARANCE).toBeGreaterThan(bars);
      await view.unmount();
    }
  });
});
