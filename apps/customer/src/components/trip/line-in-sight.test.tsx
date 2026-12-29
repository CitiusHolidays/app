import { createMemoryStore, LiveStore } from '@citius/data';
import { act, screen } from '@testing-library/react-native';
import { ScrollView } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import TripScreen from '@/app/trip/[id]/index';
import { consentRowKey, type OpenConsent, type SavedConsent } from '@/features/trips/consent-row';
import { seedDetail } from '@/specimens/seed';
import { renderWithTheme } from '@/test/render';

/** The trip page with the real children's card at its end, as a line opens there behind the bar (Call, Plan, …). */

const mockApp: { live: LiveStore } = { live: new LiveStore(createMemoryStore()) };
const mockNavigation = { addListener: () => () => undefined, dispatch: jest.fn(), getState: () => ({ key: 'stack', routes: [] }), removeListener: () => undefined };
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: () => true, push: jest.fn(), replace: jest.fn() },
  Stack: { Screen: () => null },
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
  useLocalSearchParams: () => ({ id: 'seed-kashmir' }),
  useNavigation: () => mockNavigation,
  usePreventRemove: jest.fn(),
}));
jest.mock('react-native-gesture-handler', () => ({
  ...jest.requireActual('react-native-gesture-handler'),
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
  usePanGesture: () => ({}),
}));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/lib/clients', () => ({ clients: null }));
jest.mock('@/lib/app-store', () => ({ useAppStore: () => mockApp, useStoredValue: (_key: string, initial: unknown) => [initial, jest.fn(), true] }));
jest.mock('@/lib/env', () => ({ publicConfig: { ok: false }, WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
jest.mock('expo-network', () => ({ useNetworkState: () => ({ isConnected: true, isInternetReachable: true }) }));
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
jest.mock('@/specimens/use-specimen', () => ({ useSeed: () => 'trips', useUpNextMaterial: () => 'glass' }));

const VIEW = 800;
const PAGE = 3000;
/** Where the line stands down the page, and how much of the page's top the bar with its name covers. */
const LINE = PAGE - 150;
const BAR = 100;
/** Scrolled so far, the page is at its end. */
const END = PAGE - VIEW;
const UNKNOWN = /^We don’t know yet if this was saved/;
const NOT_SAVED = 'Your consent could not be saved. Try again.';

// Every mocked host view shares one `measureLayout`.
const nativeMethods = jest.requireActual('@react-native/jest-preset/jest/MockNativeMethods').default as { measureLayout: jest.Mock };

type Told = (...event: unknown[]) => void;
/** Where the page was sent. The day plan's own scroll, which goes across, is left out. */
const scrolled = jest.fn();

/** What the phone tells the page's own scroll. */
const tell = (name: string, ...event: unknown[]) =>
  act(async () => {
    let node = screen.getByText('Children on this trip').parent;
    while (node && node.props.onScroll === undefined) node = node.parent;
    (node?.props[name] as Told | undefined)?.(...event);
  });
const scrollTo = (y: number) => tell('onScroll', { nativeEvent: { contentOffset: { x: 0, y } } });
const isLong = (height: number) => tell('onContentSizeChange', 390, height);
const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

const child = seedDetail('seed-kashmir', new Date(2026, 10, 9).getTime())!.minors[0]!;
const saved = { by: 'parent', held: null, minorTravellerId: child.travellerId, tripId: 'seed-kashmir' };
const row = (value: SavedConsent) => act(async () => void (await mockApp.live.set(consentRowKey('seed-kashmir', child.travellerId), value)));
const unknown = async () => {
  await row({ ...saved, action: 'granted', kind: 'open', refused: null, requestId: 'r', seenTurn: 0 } as unknown as OpenConsent);
  expect(screen.getByText(UNKNOWN)).toBeOnTheScreen();
};
const notSaved = async () => {
  await row({ ...saved, kind: 'settled', missed: { action: 'granted', refused: null } });
  expect(screen.getByText(NOT_SAVED)).toBeOnTheScreen();
};

/** The trip's page, `PAGE` long and scrolled to `y`. */
async function show(y: number) {
  await renderWithTheme(<TripScreen />);
  await tell('onLayout', { nativeEvent: { layout: { height: VIEW } } });
  // The bar's name, last of the page's own names for itself.
  let bar = screen.getAllByRole('header', { hidden: true, name: 'Kashmir' }).at(-1)?.parent;
  while (bar && bar.props.onLayout === undefined) bar = bar.parent;
  await act(async () => (bar?.props.onLayout as Told | undefined)?.({ nativeEvent: { layout: { height: BAR } } }));
  await isLong(PAGE);
  await scrollTo(y);
}

beforeEach(() => {
  jest.useFakeTimers();
  mockApp.live = new LiveStore(createMemoryStore());
  jest.spyOn(Reanimated, 'useAnimatedScrollHandler').mockImplementation(((handler: Told) => (event: { nativeEvent: object }) => handler(event.nativeEvent)) as never);
  jest.spyOn(ScrollView.prototype as never, 'scrollTo' as never).mockImplementation(((to: { x?: number }) => to.x === undefined && scrolled(to)) as never);
  scrolled.mockClear();
  nativeMethods.measureLayout.mockImplementation((_blocks: unknown, done: Told) => done(0, LINE, 340, 60));
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  nativeMethods.measureLayout.mockReset();
});

describe('a line that opens on the child’s card, on a page', () => {
  it('at its end comes up over the bar, and so does another one in its place', async () => {
    await show(END);
    await unknown();
    expect(scrolled).not.toHaveBeenCalled();
    await isLong(PAGE + 80);
    expect(scrolled.mock.calls).toEqual([[{ animated: true, y: END + 80 }]]);
    await scrollTo(END + 80);
    await pass(5000);
    await notSaved();
    await isLong(PAGE + 120);
    expect(scrolled).toHaveBeenCalledTimes(2);
  });

  it('at its end, but for less than the space over the bar, comes up too', async () => {
    await show(END - 20);
    await unknown();
    await isLong(PAGE + 80);
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it('at its end, too tall for the room there (the largest text), is shown from its first word', async () => {
    await show(END);
    await unknown();
    await isLong(PAGE + 700);
    expect(scrolled.mock.calls).toEqual([[{ animated: true, y: LINE - BAR - 12 }]]);
  });

  it('at its end comes up without moving under reduced motion', async () => {
    jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
    await show(END);
    await unknown();
    await isLong(PAGE + 80);
    expect(scrolled.mock.calls).toEqual([[{ animated: false, y: END + 80 }]]);
  });

  it('that grew above it first (the words for being offline), left at its end, comes up too', async () => {
    await show(END);
    await isLong(PAGE + 60);
    await pass(20_000);
    expect(scrolled).not.toHaveBeenCalled();
    await unknown();
    await isLong(PAGE + 140);
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it('that is not at its end does not move it', async () => {
    await show(END - 100);
    await unknown();
    await isLong(PAGE + 80);
    await notSaved();
    await isLong(PAGE + 120);
    expect(scrolled).not.toHaveBeenCalled();
  });

  it('at its end that grows for another reason stays where it is, long after a line too', async () => {
    await show(END);
    await isLong(PAGE + 300);
    expect(scrolled).not.toHaveBeenCalled();
    await scrollTo(END + 300);
    await unknown();
    await isLong(PAGE + 380);
    expect(scrolled).toHaveBeenCalledTimes(1);
    await scrollTo(END + 380);
    await pass(1001);
    await isLong(PAGE + 700);
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it('that opens with its line already there does not move it', async () => {
    await mockApp.live.set(consentRowKey('seed-kashmir', child.travellerId), { ...saved, action: 'granted', kind: 'open', refused: null, requestId: 'r', seenTurn: 0 });
    await show(0);
    expect(screen.getByText(UNKNOWN)).toBeOnTheScreen();
    await isLong(PAGE + 80);
    expect(scrolled).not.toHaveBeenCalled();
  });
});

describe('a line that opens while a finger scrolls the page', () => {
  it('waits for the finger, then comes up', async () => {
    await show(END);
    await tell('onScrollBeginDrag');
    await unknown();
    await isLong(PAGE + 80);
    await pass(3000);
    expect(scrolled).not.toHaveBeenCalled();
    await tell('onScrollEndDrag');
    await pass(100);
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['still there', unknown],
    ['gone since', async () => undefined],
  ])('does not make the page jump when it grows for another reason long after, the line %s', async (_state, still) => {
    await show(END);
    await unknown();
    await isLong(PAGE + 80);
    await scrollTo(END + 80);
    expect(scrolled).toHaveBeenCalledTimes(1);
    await pass(60_000);
    if (still !== unknown) await act(async () => void (await mockApp.live.remove(consentRowKey('seed-kashmir', child.travellerId))));
    await tell('onScrollBeginDrag');
    await isLong(PAGE + 500);
    await tell('onScrollEndDrag');
    await pass(3000);
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it('waits for the glide after it too, and leaves the page where the finger took it', async () => {
    await show(END);
    await tell('onScrollBeginDrag');
    await unknown();
    await isLong(PAGE + 80);
    await tell('onScrollEndDrag');
    await tell('onMomentumScrollBegin');
    await pass(2000);
    expect(scrolled).not.toHaveBeenCalled();
    await scrollTo(END - 400);
    await tell('onMomentumScrollEnd');
    await pass(2000);
    expect(scrolled).not.toHaveBeenCalled();
  });
});
