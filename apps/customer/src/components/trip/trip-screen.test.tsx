import { act, render, screen, within } from '@testing-library/react-native';
import { isValidElement, type ReactNode } from 'react';
import { AccessibilityInfo, Dimensions, StyleSheet } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { customerTheme, ThemeProvider } from '@citius/ui';

import TripScreen from '@/app/trip/[id]/index';
import { ActionTray } from '@/components/trip/actions';
const mockAddListener = jest.fn(() => () => undefined);
/** What each gesture detector drew around (its child) and with which gesture, and the drag-back pan's config. */
const mockDetected: { child: ReactNode; gesture: unknown }[] = [];
const mockPan: { config: Record<string, unknown>; gesture: object } = { config: {}, gesture: { pan: true } };

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: jest.fn(() => true), push: jest.fn(), replace: jest.fn() },
  Stack: { Screen: () => null },
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({ id: 'seed-kashmir' }),
  useNavigation: () => ({ addListener: mockAddListener, removeListener: () => undefined }),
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
jest.mock('@/specimens/use-specimen', () => ({ useSeed: () => 'trips', useUpNextMaterial: () => 'glass' }));
jest.mock('@citius/core/clock', () => ({ ...jest.requireActual('@citius/core/clock'), useToday: () => new Date(2026, 10, 9).getTime() }));

const show = () =>
  render(
    <ThemeProvider theme={customerTheme}>
      <TripScreen />
    </ThemeProvider>
  );

type Instance = ReturnType<typeof screen.getByText>;

/** The compact bar itself, whatever holds its title in the line. */
function compactBar() {
  let node = (screen.getByRole('header', { name: 'Kashmir', hidden: true }) as Instance).parent;
  while (node && StyleSheet.flatten(node.props.style)?.borderBottomWidth === undefined) node = node.parent;
  return StyleSheet.flatten(node?.props.style);
}

describe('the trip screen', () => {
  it('draws the destination as the header from the seed', async () => {
    await show();
    expect(screen.getAllByText('Kashmir').length).toBeGreaterThan(0);
    expect(screen.getByRole('header', { name: /Kashmir/ })).toBeOnTheScreen();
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
      await atScale(2);
      expect(screen.queryByText(/^Asha and Mira/)).toBeNull();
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

  it('floats Call, Plan, Updates and Email in the tray', async () => {
    await show();
    for (const label of ['Call', 'Plan', 'Updates', 'Email']) expect(screen.getByRole('button', { name: label })).toBeOnTheScreen();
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
    let at = screen.getByRole('button', { name: 'Call' }).parent;
    while (at && typeof at.props.onAccessibilityEscape !== 'function') at = at.parent;
    expect(at).not.toBeNull();
    at?.props.onAccessibilityEscape();
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('goes to Journeys when dragged back on a trip opened cold from a link, with nothing under it', async () => {
    const { router } = jest.requireMock<{ router: { back: jest.Mock; canGoBack: jest.Mock; replace: jest.Mock } }>('expo-router');
    router.back.mockClear();
    router.replace.mockClear();
    router.canGoBack.mockReturnValueOnce(false);
    await show();
    const on = (name: string) => mockPan.config[name] as (event: object) => void;
    on('onTouchesDown')({ changedTouches: [{ absoluteX: 200, absoluteY: 300 }], numberOfTouches: 1 });
    on('onActivate')({});
    on('onUpdate')({ absoluteY: 500, translationY: 188, velocityY: 0 });
    on('onDeactivate')({ velocityY: 0 });
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith('/');
  });

  it('listens for the way back on iOS, to fly the card home', async () => {
    mockAddListener.mockClear();
    await show();
    expect(mockAddListener).toHaveBeenCalledWith('transitionStart', expect.any(Function));
  });
});
