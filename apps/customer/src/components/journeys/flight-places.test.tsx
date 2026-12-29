import type { TripSummary } from '@citius/backend/customer';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Dimensions, View } from 'react-native';

import { renderWithTheme } from '@/test/render';
import { all, type Box, type Drawn, layOut, type Placed } from '@/test/touch';

import { clearFlight, readyFlight } from './flight';
import { flightCourse } from './flight-course';
import { FlightOverlay } from './flight-overlay';
import { JourneyRail } from './rail';
import { windowSizes } from './sizes';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://example.com' }));
jest.mock('react-native-screens', () => ({ FullWindowOverlay: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-native-gesture-handler', () => ({ ...jest.requireActual('react-native-gesture-handler'), GestureDetector: ({ children }: { children: React.ReactNode }) => children, usePanGesture: () => ({}) }));
jest.mock('expo-image', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Image: ({ style, ...props }: { style?: object }) => <Box {...props} style={style} /> };
});
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
jest.mock('@/i18n/i18n', () => {
  const i18n = jest.requireActual('@/i18n/create-i18n').createI18n(jest.requireActual('@/i18n/languages').languageFor('en'));
  return { useI18n: () => i18n };
});

const now = new Date(2026, 11, 11, 10).getTime();
const trips = (
  [
    ['kashmir', 'Kashmir', '2026-12-09', '2026-12-16'],
    ['japan', 'Japan: Tokyo and Kyoto', '2026-12-23', '2026-12-30'],
    ['vietnam', 'Vietnam', '2027-02-14', '2027-02-21'],
    ['amalfi', 'Amalfi Coast', '2027-03-14', '2027-03-21'],
  ] as const
).map(([tripId, destination, travelStartDate, travelEndDate]): TripSummary => ({ cover: null, destination, groupCode: null, groupName: 'Synthetic group', jobCode: 'JC-1', minorCount: 0, phase: 'upcoming', role: 'traveller', travelEndDate, travelStartDate, travellerName: null, tripId }));
const device = { screen: Dimensions.get('screen'), window: Dimensions.get('window') };
const reanimated = jest.requireMock<{ useAnimatedScrollHandler: (read: (event: unknown) => void) => unknown }>('react-native-reanimated');

const treeUnder = (testID: string): Drawn => {
  const find = (node: Drawn): Drawn | undefined => (node.props.testID === testID ? node : node.children?.flatMap((child) => (typeof child === 'string' ? [] : (find(child) ?? [])))[0]);
  return find(screen.toJSON() as unknown as Drawn)!;
};
const views = (root: Placed, wanted: (view: Placed) => boolean) => all(root).filter(wanted);
const named = (testID: string) => (view: Placed) => view.drawn.props.testID === testID;

describe('the tapped window in the layer, beside Journeys as it stands', () => {
  beforeAll(() => {
    jest.spyOn(reanimated, 'useAnimatedScrollHandler').mockImplementation((read) => ({ nativeEvent }: { nativeEvent: unknown }) => read(nativeEvent));
  });
  afterAll(() => {
    jest.restoreAllMocks();
    Dimensions.set(device);
  });

  it.each([
    [402, 874, 1],
    [360, 780, 1],
    [360, 780, 3.1],
  ])('%i wide and %i tall at text size %d: every window to be seen at every rest is within a point of the real one', async (width, height, fontScale) => {
    await act(async () => Dimensions.set({ screen: { ...device.screen, fontScale, height, width }, window: { ...device.window, fontScale, height, width } }));
    const { pitch, unit } = windowSizes({ height, large: fontScale > 2, width });
    let compared = 0;
    for (let rest = 0; rest < trips.length; rest += 1) {
      await renderWithTheme(
        <View style={{ height, width }} testID="phone">
          <JourneyRail now={now} onOpen={() => undefined} onPressIn={() => undefined} trips={trips} />
        </View>
      );
      await fireEvent.scroll(screen.getByTestId('rail-list'), { nativeEvent: { contentOffset: { x: rest * pitch, y: 0 } } });
      const [page] = layOut([{ drawn: treeUnder('phone'), fontScale, scrolled: rest * pitch, width }]) as [Placed];
      const real = trips.flatMap((trip) => {
        const [button] = views(page, named(`window-${trip.tripId}`));
        const [picture] = button ? views(button, named('window-small')) : [];
        // The glass's plain rectangle, which is what a tap measures.
        const [glass] = button ? views(button, ({ drawn }) => drawn.props.collapsable === false && drawn.props.testID === undefined && (drawn.children ?? []).length === 0) : [];
        if (!picture || !glass) return [];
        const [left, , wide] = picture.box;
        return left + wide > 1 && left < width - 1 ? [{ glass: glass.box, picture: picture.box, trip }] : [];
      });
      expect(real.length).toBeGreaterThan(rest === 0 ? 0 : 1);
      await screen.unmount();
      for (const { glass, picture, trip } of real) {
        const centre = { x: glass[0] + glass[2] / 2, y: glass[1] + glass[3] / 2 };
        await renderWithTheme(
          <View style={{ height, width }} testID="phone">
            <FlightOverlay />
          </View>
        );
        await act(async () => readyFlight({ back: { height: 0, width: 0, x: 0, y: 0 }, cardPixelWidth: 1, course: flightCourse({ centre, hero: height - 96, photo: null, screen: { height, width }, unit, up: 0.5 }), trip, tripId: trip.tripId, up: 0.5 }));
        // Bare wall and one window: nothing else of Journeys is drawn a second time.
        expect(screen.queryAllByText(/./, { includeHiddenElements: true })).toEqual([]);
        const [layer] = layOut([{ drawn: treeUnder('phone'), fontScale, width }]) as [Placed];
        for (const part of ['flight-back', 'flight-frame']) {
          const [found] = views(layer, named(part));
          (found!.box as Box).forEach((side, index) => expect(Math.abs(side - picture[index]!)).toBeLessThanOrEqual(1));
          compared += 1;
        }
        await act(async () => clearFlight());
        await screen.unmount();
      }
    }
    expect(compared).toBeGreaterThanOrEqual(2 * (2 * trips.length - 1));
  }, 30_000);
});
