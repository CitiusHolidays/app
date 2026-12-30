import { act, render, screen, within } from '@testing-library/react-native';
import { isValidElement, type ReactNode } from 'react';
import { AccessibilityInfo, Dimensions, StyleSheet } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { customerTheme, ThemeProvider } from '@citius/ui';

import { underClock } from '@/components/clock-over';
import TripScreen from '@/app/trip/[id]/index';
import { clearFlight, flightMotion, flightStore, openThrough, turnFlight } from '@/components/journeys/flight';
import { leavingColdTrip, UNSEEN_FADE_MS } from '@/components/journeys/grown-trip';
import { ActionTray } from '@/components/trip/actions';
import { picturesDrawn } from '@/test/flight';
import * as seeded from '@/specimens/use-seeded-data';

/** What holds the page back from closing, as the route last asked for it. */
const mockHeld: { back: (event: object) => void; on: boolean } = { back: () => undefined, on: false };
const mockOptions = jest.fn();
const mockNavigation = { addListener: () => () => undefined, dispatch: jest.fn(), getState: () => ({ key: 'stack', routes: [] }), removeListener: () => undefined };
/** What each gesture detector drew around (its child) and with which gesture, and the drag-back pan's config. */
const mockDetected: { child: ReactNode; gesture: unknown }[] = [];
const mockPan: { config: Record<string, unknown>; gesture: object } = { config: {}, gesture: { pan: true } };

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: jest.fn(() => true), push: jest.fn(), replace: jest.fn() },
  Stack: { Screen: ({ options }: { options: object }) => (mockOptions(options), null) },
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
  useNavigation: () => mockNavigation,
  useLocalSearchParams: () => ({ id: 'seed-kashmir' }),
  usePreventRemove: (on: boolean, back: (event: object) => void) => Object.assign(mockHeld, { back, on }),
}));
// The real module (its Jest setup mocks the native side) for the kit's press gestures; the drag-back pan is stubbed.
jest.mock('react-native-gesture-handler', () => ({
  ...jest.requireActual('react-native-gesture-handler'),
  GestureDetector: ({ children, gesture }: { children: React.ReactNode; gesture: unknown }) => {
    mockDetected.push({ child: children, gesture });
    return children;
  },
  GestureStateManager: { activate: jest.fn(), fail: jest.fn() },
  usePanGesture: (config: Record<string, unknown>) => {
    mockPan.config = config;
    return mockPan.gesture;
  },
}));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('@/lib/clients', () => ({ clients: null }));
jest.mock('@/lib/app-store', () => {
  const { createMemoryStore, LiveStore, useLiveValue } = jest.requireActual('@citius/data');
  const live = new LiveStore(createMemoryStore());
  return { useAppStore: () => ({ live }), useStoredValue: (key: string | null, initial: unknown) => useLiveValue(live, key, initial) };
});
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
// The photo is left out, but for the test of its place in the header, which draws the real one.
let mockRealCover = false;
jest.mock('@/components/destination-cover', () => {
  const { DestinationCover } = jest.requireActual('@/components/destination-cover');
  return { DestinationCover: (props: object) => (mockRealCover ? <DestinationCover {...props} /> : null) };
});
jest.mock('expo-network', () => ({ useNetworkState: () => ({ isConnected: true, isInternetReachable: true }) }));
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
jest.mock('@/specimens/use-specimen', () => ({ useSeed: () => 'trips', useUpNextMaterial: () => 'glass' }));
jest.mock('@citius/core/clock', () => ({ ...jest.requireActual('@citius/core/clock'), useToday: () => new Date(2026, 10, 9).getTime() }));

const page = () => (
  <ThemeProvider theme={customerTheme}>
    <TripScreen />
  </ThemeProvider>
);
const show = () => render(page());

type Instance = ReturnType<typeof screen.getByText>;

/** The compact bar's title: it is drawn over the page, so it comes after the poster's own. */
const compactTitle = () => screen.getAllByRole('header', { name: 'Kashmir', hidden: true }).at(-1) as Instance;
/** The bar itself, whatever holds its title in the line. */
function compactBar() {
  let node = compactTitle().parent;
  while (node && StyleSheet.flatten(node.props.style)?.borderBottomWidth === undefined) node = node.parent;
  return StyleSheet.flatten(node?.props.style);
}

describe('the trip screen', () => {
  it('draws the destination as the header from the seed', async () => {
    await show();
    expect(screen.getAllByText('Kashmir').length).toBeGreaterThan(0);
    expect(screen.getByRole('header', { name: /Kashmir/ })).toBeOnTheScreen();
  });

  it("gives the photo the header's size: Kashmir's boat clears the words over its own water, with no top scrim", async () => {
    mockRealCover = true;
    try {
      await show();
      expect(screen.getByTestId('cover-water', { includeHiddenElements: true })).toBeTruthy();
      // The scrim's own colour at the top; the header's words bring their own shade.
      expect(JSON.stringify(screen.toJSON())).not.toContain(customerTheme.color.scrimTop);
    } finally {
      mockRealCover = false;
    }
  });

  it("says the party by first name beside their faces, and at a large text size leaves the poster to the destination", async () => {
    const window = Dimensions.get('window');
    const atScale = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
    try {
      await atScale(1);
      await show();
      expect(screen.getByText(/^Asha and Mira · Group /)).toBeOnTheScreen();
      // Her face on the poster, beside any on the sheet.
      const faces = screen.getAllByText('AR', { includeHiddenElements: true }).length;
      // The type block carries its own darkening, so the title reads on a white sky at any size.
      expect(screen.getByTestId('text-scrim', { includeHiddenElements: true })).toBeTruthy();
      expect(screen.getAllByText('Rao family · Kashmir in December')).toHaveLength(1);
      await atScale(2);
      expect(screen.queryByText(/^Asha and Mira/)).toBeNull();
      // The group and the dates are said once, on the sheet; the poster keeps the place and its days.
      expect(screen.getAllByText('Rao family · Kashmir in December')).toHaveLength(1);
      expect(screen.getAllByRole('header', { name: 'Kashmir', hidden: true })).toHaveLength(2);
      expect(screen.queryAllByText('AR', { includeHiddenElements: true })).toHaveLength(faces - 1);
      expect(screen.getByText('You: Asha Rao')).toBeOnTheScreen();
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });

  it('leads the sheet with today while the trip is under way, then the plan', async () => {
    await show();
    expect(screen.getAllByText('Today').length).toBeGreaterThan(0);
    expect(screen.getByTestId('up-next')).toBeOnTheScreen();
    expect(screen.getByText('Full plan')).toBeOnTheScreen();
  });

  // React Native's Yoga keeps the legacy StretchFlexBasis errata: in the page's scroll, a growing
  // child of a content-sized column takes the scroll's remaining height. The Up next card's pill
  // once could grow, and the card ran on for screens; the sheet sizes everything to its content.
  it('sizes the sheet to its content: nothing in a column of it can grow down the page', async () => {
    await show();
    let sheet: Instance | null = screen.getByText('See the day');
    while (sheet && StyleSheet.flatten(sheet.props.style)?.borderTopLeftRadius === undefined) sheet = sheet.parent;
    expect(sheet).not.toBeNull();
    const growing: string[] = [];
    const visit = (node: Instance) => {
      const across = String(StyleSheet.flatten(node.props.style)?.flexDirection ?? 'column').startsWith('row');
      for (const child of node.children) {
        if (typeof child === 'string') continue;
        const style = StyleSheet.flatten(child.props.style) ?? {};
        if (!across && ((style.flexGrow ?? 0) > 0 || (typeof style.flex === 'number' && style.flex > 0))) growing.push(JSON.stringify(style));
        visit(child);
      }
    };
    visit(sheet!);
    expect(growing).toEqual([]);
  });

  it('says whom the tray’s Call rings, under the one word seen', async () => {
    await show();
    // The manager's own row has a round Call button of the same name, with no word on it.
    const named = screen.getAllByRole('button', { name: 'Call Rahul Mehta' });
    expect(named.filter((button) => within(button).queryByText('Call'))).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Call' })).toBeNull();
  });

  it('floats Plan, Updates and Email in the tray beside it', async () => {
    await show();
    for (const label of ['Plan', 'Updates', 'Email']) expect(screen.getByRole('button', { name: label })).toBeOnTheScreen();
  });

  // Android gives touches to a view at no opacity: at the top of the page the unseen tray opened the
  // plan (or a call) on a tap, and stopped a scroll begun over it.
  it('lets touches through where the tray is until it has risen in', async () => {
    const scrollY = Reanimated.makeMutable(0);
    // Jest's Reanimated never runs a reaction: this one runs the tray's by hand after each scroll.
    let react = () => undefined as void;
    let before: unknown = null;
    const reaction = jest.spyOn(Reanimated, 'useAnimatedReaction').mockImplementation((prepare, run) => {
      react = () => {
        const now = prepare();
        run(now, before as typeof now | null);
        before = now;
      };
    });
    try {
      await render(
        <ThemeProvider theme={customerTheme}>
          <ActionTray detail={undefined} revealAt={300} scrollY={scrollY} tripId="seed-kashmir" />
        </ThemeProvider>
      );
      const touches = () => {
        let node: Instance | null = screen.getByRole('button', { name: 'Plan' });
        while (node && node.props.pointerEvents === undefined) node = node.parent;
        return node?.props.pointerEvents;
      };
      const scrollTo = (y: number) =>
        act(async () => {
          scrollY.set(y);
          react();
        });
      await scrollTo(0);
      expect(touches()).toBe('none');
      await scrollTo(300);
      expect(touches()).toBe('box-none');
      await scrollTo(0);
      expect(touches()).toBe('none');
    } finally {
      reaction.mockRestore();
    }
  });

  it("sets today's day card's Today pill on the line with its day and date", async () => {
    await show();
    const line = screen.getByTestId('day-today').parent as Instance;
    expect(StyleSheet.flatten(line.props.style)?.flexDirection).toBe('row');
    expect(within(line).getByText(/^Day \d+ · /)).toBeOnTheScreen();
  });

  it("keeps a day card's title clear of its date at the largest text, in its own box", async () => {
    const window = Dimensions.get('window');
    await act(async () => Dimensions.set({ screen: { ...window, fontScale: 2 }, window: { ...window, fontScale: 2 } }));
    await show();
    const card = screen.getByTestId('day-today').parent!.parent as Instance;
    const [title, date] = [card.children[0] as Instance, within(card).getByText(/^Day \d+ · /)];
    expect(StyleSheet.flatten(title!.props.style).overflow).toBe('hidden');
    // What does not fit is left out by whole words (day-pager.test.tsx), so the phone gets no line to cut at.
    expect(title!.props.numberOfLines).toBeUndefined();
    for (const text of [title!, date]) expect(text.props.maxFontSizeMultiplier).toBeLessThanOrEqual(1.4);
    await act(async () => Dimensions.set({ screen: window, window }));
  });

  it("draws the compact bar on the page's paper", async () => {
    await show();
    const bar = compactBar();
    expect(bar?.backgroundColor).toBe(customerTheme.color.paper);
  });

  it('keeps the tray solid navy and the compact bar solid paper under Reduce Transparency', async () => {
    const trayOf = () => {
      let node: Instance | null = screen.getByRole('button', { name: 'Plan' });
      while (node && StyleSheet.flatten(node.props.style)?.flexWrap !== 'wrap') node = node.parent;
      return StyleSheet.flatten(node?.props.style);
    };
    const asked = jest.spyOn(AccessibilityInfo, 'isReduceTransparencyEnabled').mockResolvedValue(true);
    try {
      await show();
      await act(async () => undefined);
      expect(trayOf()?.backgroundColor).toBe(customerTheme.color.navy);
      // The compact bar is the page's own solid paper, with or without the setting.
      const bar = compactBar();
      expect(bar?.backgroundColor).toBe(customerTheme.color.paper);
    } finally {
      asked.mockResolvedValue(false);
    }
  });

  it("has the page's content scroll wait for the drag-back, so a pull at the top takes the page (iOS)", async () => {
    mockDetected.length = 0;
    await show();
    // The page's own scroll (the one reporting its offset), wrapped so the drag-back can hold it.
    const scroll = mockDetected.find(({ child }) => isValidElement<{ onScroll?: unknown }>(child) && child.props.onScroll !== undefined);
    expect(scroll).toBeDefined();
    expect(scroll?.gesture).not.toBe(mockPan.gesture);
    expect(mockPan.config.block).toBe(scroll?.gesture);
  });

  it("leaves on VoiceOver's escape scrub, since the edge swipe is off here", async () => {
    const { router } = jest.requireMock<{ router: { back: jest.Mock } }>('expo-router');
    router.back.mockClear();
    await show();
    // The escape scrub goes from what VoiceOver is on up through what holds it: from a tray button up.
    let at = screen.getByRole('button', { name: 'Email' }).parent;
    while (at && typeof at.props.onAccessibilityEscape !== 'function') at = at.parent;
    expect(at).not.toBeNull();
    at?.props.onAccessibilityEscape();
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('goes to Journeys when dragged back on a trip opened cold from a link, with nothing under it', async () => {
    const { router } = jest.requireMock<{ router: { back: jest.Mock; canGoBack: jest.Mock; replace: jest.Mock } }>('expo-router');
    router.back.mockClear();
    router.replace.mockClear();
    router.canGoBack.mockReturnValueOnce(false).mockReturnValueOnce(false);
    await show();
    // Journeys takes its place with the same fade.
    expect(leavingColdTrip()).toBe(true);
    const on = (name: string) => mockPan.config[name] as (event: object) => void;
    on('onTouchesDown')({ changedTouches: [{ absoluteX: 200, absoluteY: 300 }], numberOfTouches: 1 });
    on('onActivate')({});
    on('onUpdate')({ absoluteY: 500, translationY: 188, velocityY: 0 });
    on('onDeactivate')({ velocityY: 0 });
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith('/');
  });

  it('keeps Back over the page, not in what scrolls away under it', async () => {
    await show();
    const backs = screen.getAllByRole('button', { name: 'Back' });
    expect(backs).toHaveLength(1);
    let node: Instance | null = backs[0]!;
    const above: Record<string, unknown>[] = [];
    for (; node; node = node.parent) above.push(node.props);
    expect(above.some((props) => props.onScroll !== undefined)).toBe(false);
    expect(above.some((props) => props.testID === 'pinned-back')).toBe(true);
  });

  it('fades in and out, and closes at once on Back, when it did not come through a window', async () => {
    await show();
    expect(mockHeld.on).toBe(false);
    expect(mockOptions).toHaveBeenLastCalledWith(expect.objectContaining({ animation: 'fade', statusBarStyle: 'light' }));
    // The large map opened from here has to suit that white clock.
    const { useFocusEffect } = jest.requireMock<{ useFocusEffect: jest.Mock<void, [() => () => void]> }>('expo-router');
    const leave = useFocusEffect.mock.lastCall![0]();
    expect(underClock()).toBe('photo');
    leave();
    expect(underClock()).toBe('paper');
  });

  describe('opened through its window', () => {
    const closed = mockNavigation.dispatch;
    const flight = { cardPixelWidth: 1200, trip: { cover: null, tripId: 'seed-kashmir' }, tripId: 'seed-kashmir' } as never;
    beforeEach(() => {
      jest.useFakeTimers();
      closed.mockClear();
      openThrough(flight, () => undefined);
      picturesDrawn();
    });
    afterEach(async () => {
      await act(async () => clearFlight());
      jest.useRealTimers();
    });
    const pass = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

    it('has no animation anyone sees, and dark icons while the clock still stands on the wall', async () => {
      await show();
      expect(mockOptions).toHaveBeenLastCalledWith(expect.objectContaining({ animation: 'fade', animationDuration: UNSEEN_FADE_MS, statusBarStyle: 'dark' }));
    });

    it('goes back through the window on Back, by the button or the phone’s own, and closes only once it is in its seat', async () => {
      await show();
      await pass(1400);
      expect(mockHeld.on).toBe(true);
      const repeat = jest.fn();
      await act(async () => mockHeld.back({ data: { action: { type: 'GO_BACK' } }, repeat }));
      await pass(300);
      expect(flightStore.get()?.phase).toBe('back');
      expect(closed).not.toHaveBeenCalled();
      await pass(700);
      expect(flightMotion.progress.get()).toBe(0);
      expect(mockHeld.on).toBe(false);
      expect(closed).toHaveBeenCalledTimes(1);
      expect(repeat).not.toHaveBeenCalled();
    });

    it('still closes when the trip is taken away on its way back, and says so on the page', async () => {
      const view = await show();
      await pass(1400);
      await act(async () => mockHeld.back({ data: { action: { type: 'GO_BACK' } }, repeat: jest.fn() }));
      await pass(150);
      const real = seeded.useTripData;
      const taken = jest.spyOn(seeded, 'useTripData').mockImplementation((id) => ({ ...real(id), summary: undefined, trip: { data: null, savedAt: null, status: 'live' } }));
      try {
        await view.rerender(page());
        expect(screen.queryByText('Plan')).toBeNull();
        await pass(900);
        expect(closed).toHaveBeenCalledTimes(1);
      } finally {
        taken.mockRestore();
      }
    });

    it('turns round when Back is pressed as it opens', async () => {
      await show();
      await pass(200);
      await act(async () => mockHeld.back({ data: { action: { type: 'POP' } }, repeat: jest.fn() }));
      await pass(1200);
      expect(closed).toHaveBeenCalledTimes(1);
    });

    it('stays when it is opened again some other way as the last one lands', async () => {
      await act(async () => turnFlight(0));
      await pass(100);
      expect(flightStore.get()?.phase).toBe('landing');
      await show();
      await pass(50);
      expect(closed).not.toHaveBeenCalled();
    });

    it('lets a link that takes its place go ahead at once, with nothing left over it', async () => {
      await show();
      await pass(200);
      const repeat = jest.fn();
      await act(async () => mockHeld.back({ data: { action: { type: 'REPLACE' } }, repeat }));
      expect(repeat).toHaveBeenCalledTimes(1);
      expect(flightStore.get()).toBeNull();
      expect(flightMotion.shown.get()).toBe(0);
    });
  });
});
