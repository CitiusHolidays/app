import { act, fireEvent, screen } from '@testing-library/react-native';
import { Dimensions, Text } from 'react-native';

import { TripUnavailable } from '@/components/trip-states';
import { RoundBackButton } from '@/components/round-button';
import { renderWithTheme } from '@/test/render';

import { clearFlight, flightMotion, flightStore, openThrough } from './flight';
import { FingersHeard } from './fingers-heard';

type Handler = (event: Record<string, unknown>) => void;
const mockHeard: { config: Record<string, unknown>; failed: number[] } = { config: {}, failed: [] };
jest.mock('react-native-gesture-handler', () => ({
  ...jest.requireActual('react-native-gesture-handler'),
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
  GestureStateManager: { activate: () => { throw new Error('takes the touch'); }, fail: (tag: number) => mockHeard.failed.push(tag) },
  useManualGesture: (config: Record<string, unknown>) => {
    mockHeard.config = config;
    return {};
  },
}));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), canGoBack: () => true }, Stack: { Screen: () => null } }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/i18n/i18n', () => {
  const i18n = jest.requireActual('@/i18n/create-i18n').createI18n(jest.requireActual('@/i18n/languages').languageFor('en'));
  return { useI18n: () => i18n };
});

const { away, closedBy, flying, shown } = flightMotion;
const landing = () => {
  flying.set(1);
  away.set(true);
  shown.set(1);
};
afterEach(() => act(async () => clearFlight()));

describe('a finger anywhere in the app', () => {
  it('is heard as it comes down and given up at once: on the tabs it takes the closing window away', async () => {
    await renderWithTheme(<FingersHeard><Text>the app</Text></FingersHeard>);
    expect(screen.getByText('the app')).toBeOnTheScreen();
    const { height } = Dimensions.get('window');
    const down = (y: number) => (mockHeard.config.onTouchesDown as Handler)({ changedTouches: [{ absoluteX: 200, absoluteY: y }], handlerTag: 7, numberOfTouches: 1 });
    landing();
    down(height / 2);
    expect(shown.get()).toBe(1);
    down(height - 40);
    expect(shown.get()).toBe(0);
    expect(mockHeard.failed).toEqual([7, 7]);
    expect(mockHeard.config.cancelsTouchesInView).toBe(false);
  });
});

describe('the button that sends a trip back', () => {
  it.each([
    ['Back', <RoundBackButton key="back" />],
    ['Close', <TripUnavailable key="close" />],
  ])('says where it is: %s', async (name, page) => {
    await act(async () => {
      openThrough({ cardPixelWidth: 1, trip: { cover: null, tripId: 'kashmir' }, tripId: 'kashmir' } as never, () => undefined);
    });
    expect(flightStore.get()).not.toBeNull();
    await renderWithTheme(page);
    const currentTarget = { measureInWindow: (done: (...sides: number[]) => void) => done(100, 400, 120, 48) };
    await fireEvent.press(screen.getByRole('button', { name }), { currentTarget });
    expect(closedBy.get()?.place).toEqual({ height: 72, width: 144, x: 88, y: 388 });
  });
});
