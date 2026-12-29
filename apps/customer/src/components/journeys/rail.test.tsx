import type { TripSummary } from '@citius/backend/customer';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { tapWaits } from './card-open';
import { DRAWN_WAIT_MS } from './flight';
import { JourneyRail } from './rail';
import { windowSizes } from './sizes';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://example.com' }));
jest.mock('expo-image', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Image: (props: object) => <Box {...props} /> };
});
jest.mock('@/components/destination-cover', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { DestinationCover: () => <Box testID="photo" /> };
});
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const i18n = createI18n(languageFor('en'));
  return { useI18n: () => i18n };
});

// Every mocked host view shares one `measureInWindow`.
const nativeMethods = jest.requireActual('@react-native/jest-preset/jest/MockNativeMethods').default as { measureInWindow: jest.Mock };
const hidden = { includeHiddenElements: true };
const now = new Date(2026, 10, 3, 10).getTime();
const trip = (tripId: string, destination: string, more: Partial<TripSummary> = {}): TripSummary => ({
  cover: { path: `/${tripId}.webp`, placeholder: 'x' },
  destination,
  groupCode: 'B01',
  groupName: 'Synthetic group',
  jobCode: 'JC-1',
  minorCount: 1,
  phase: 'upcoming',
  role: 'traveller',
  travelEndDate: '2026-11-20',
  travelStartDate: '2026-11-15',
  travellerName: 'Asha Testguest',
  tripId,
  ...more,
});
const bali = trip('t1', 'Bali');
const rail = (trips: TripSummary[], props: { at?: number; onOpen?: jest.Mock; onPressIn?: jest.Mock } = {}) => (
  <JourneyRail now={props.at ?? now} onOpen={props.onOpen ?? jest.fn()} onPressIn={props.onPressIn ?? jest.fn()} trips={trips} />
);
const large = () => screen.queryAllByTestId('window-large', hidden);
/** Every picture on the screen arrives, the small ones first. */
const artArrives = async () => {
  for (const picture of screen.queryAllByTestId('window-small', hidden)) await fireEvent(picture, 'display');
  for (const picture of large()) await fireEvent(picture, 'display');
};

// The phone the pictures were drawn at, at its normal text size.
const device = Dimensions.get('screen');
const phone = Dimensions.get('window');
beforeAll(() => Dimensions.set({ screen: { ...device, fontScale: 1, height: 874, width: 402 }, window: { ...phone, fontScale: 1, height: 874, width: 402 } }));
afterAll(() => Dimensions.set({ screen: device, window: phone }));

describe('the windows on the wall', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('draws at most two windows from the large pictures, however many trips there are', async () => {
    await renderWithTheme(rail(['a', 'b', 'c', 'd', 'e'].map((id) => trip(id, id))));
    // Three layers to a window.
    expect(large()).toHaveLength(6);
    // The front trip, the next one, and one more in small pictures for the row to move to.
    expect(screen.getAllByTestId('photo', hidden)).toHaveLength(3);
  });

  it('draws a lone trip beside a window of the same wall, shut, and does not slide', async () => {
    await renderWithTheme(rail([bali]));
    expect(large()).toHaveLength(6);
    expect(screen.getAllByTestId('photo', hidden)).toHaveLength(1);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByTestId('rail-list').props.scrollEnabled).toBe(false);
  });

  it('loads no photo behind a shade that is shut', async () => {
    await renderWithTheme(rail([trip('far', 'Vietnam', { travelEndDate: '2027-03-08', travelStartDate: '2027-03-01' })]));
    expect(screen.queryByTestId('photo', hidden)).toBeNull();
  });

  it('shows the drawn sky for a trip with no photo', async () => {
    await renderWithTheme(rail([trip('t1', 'Bali', { cover: null })]));
    expect(screen.getByTestId('drawn-sky', hidden)).toBeTruthy();
  });

  it('reads as one button with everything the trip has to say', async () => {
    await renderWithTheme(rail([bali]));
    expect(screen.getByRole('button', { name: 'Bali, 12 days to go, 15 to 20 November 2026, 5 nights, Synthetic group, You: Asha Testguest, With 1 child, Group B01' })).toBeOnTheScreen();
  });

  it('leaves the group out when there is none, or the trip was saved before groups existed', async () => {
    const { groupCode: _dropped, ...savedByOlderBuild } = bali;
    for (const summary of [{ ...bali, groupCode: null }, savedByOlderBuild]) {
      await renderWithTheme(rail([summary]));
      expect(screen.queryByRole('button', { name: /Group B01/ })).toBeNull();
      expect(screen.getByRole('button', { name: /With 1 child$/ })).toBeOnTheScreen();
    }
  });

  it('still says who travels when the trip names no traveller and no group', async () => {
    await renderWithTheme(rail([{ ...bali, groupCode: null, travellerName: null }]));
    expect(screen.getByRole('button', { name: /Synthetic group, With 1 child$/ })).toBeOnTheScreen();
  });

  it('draws a trip under way as one little window per day, and says the day in words', async () => {
    await renderWithTheme(rail([bali], { at: new Date(2026, 10, 17, 10).getTime() }));
    expect(screen.getByTestId('day-windows', hidden).children).toHaveLength(6);
    expect(screen.getByText('Day 3 of 6', hidden)).toBeTruthy();
  });

  it('draws more days than fit as one line', async () => {
    await renderWithTheme(rail([{ ...bali, travelEndDate: '2026-12-20' }], { at: new Date(2026, 10, 17, 10).getTime() }));
    expect(screen.queryByTestId('day-windows', hidden)).toBeNull();
    expect(screen.getByTestId('day-line', hidden)).toBeTruthy();
  });

  it('shows a long destination in full at every text size (round 2: titles never cut)', async () => {
    const long = 'Thiruvananthapuram and the Kerala Backwaters';
    const window = Dimensions.get('window');
    try {
      for (const fontScale of [1, 3.1]) {
        await act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
        await renderWithTheme(rail([trip('t1', long)]));
        expect(screen.getByText(long, hidden).props.numberOfLines).toBeUndefined();
      }
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });

  it('starts the trip photo as soon as a finger is on the window, or on its words', async () => {
    const onPressIn = jest.fn();
    await renderWithTheme(rail([bali], { onPressIn }));
    await fireEvent(screen.getByRole('button'), 'pressIn');
    await fireEvent(screen.getByText('Bali', hidden), 'pressIn');
    expect(onPressIn.mock.calls).toEqual([[bali], [bali]]);
  });
});

describe('a window coming back into sight', () => {
  const slide = (windows: number) => fireEvent.scroll(screen.getByTestId('rail-list'), { nativeEvent: { contentOffset: { x: windows * 290, y: 0 } } });
  const reanimated = jest.requireMock<{ useAnimatedScrollHandler: (read: (event: unknown) => void) => unknown }>('react-native-reanimated');
  type Node = { children: (Node | string)[]; props: { source?: number; style?: unknown; testID?: string } };
  const pictures = (id: string) => {
    const found: Node[] = [];
    const look = (node: Node | string) => {
      if (typeof node === 'string') return;
      if (node.props.testID?.startsWith('window-') && node.props.source) found.push(node);
      node.children.forEach(look);
    };
    look(screen.getByTestId(`window-${id}`) as unknown as Node);
    return found;
  };
  const opacity = ({ props }: Node) => (StyleSheet.flatten(props.style as never) as { opacity?: number } | undefined)?.opacity ?? 1;
  beforeEach(() => jest.spyOn(reanimated, 'useAnimatedScrollHandler').mockImplementation((read) => ({ nativeEvent }: { nativeEvent: unknown }) => read(nativeEvent)));
  afterEach(() => jest.restoreAllMocks());

  it('has kept its small pictures all along, however far the row went', async () => {
    await renderWithTheme(rail(['a', 'b', 'c', 'd', 'e'].map((id) => trip(id, id))));
    await artArrives();
    const small = pictures('a').filter(({ props }) => props.testID === 'window-small');
    expect(small.map(opacity)).toEqual([0, 0, 0]);
    for (const at of [1, 2, 3, 4, 3, 2]) {
      await slide(at);
      const now_ = pictures('a');
      // The very same pictures, on screen the moment the large ones go: none is loaded again.
      expect(now_).toHaveLength(3);
      now_.forEach((picture, index) => expect(picture === small[index]).toBe(true));
      expect(now_.map(opacity)).toEqual([1, 1, 1]);
    }
    await slide(0);
    // Large again, and still in small until those are drawn.
    const back = pictures('a');
    expect(back.filter(({ props }) => props.testID === 'window-small').map(opacity)).toEqual([1, 1, 1]);
    expect(back.filter(({ props }) => props.testID === 'window-large').map(opacity)).toEqual([0, 0, 0]);
  });

  it('shows nothing of itself, not its bare glass, before its pictures are drawn', async () => {
    await renderWithTheme(rail([bali]));
    type Up = { parent: Up | null; props: { style?: unknown } };
    const shown = () => {
      const found = [];
      for (let node = screen.getByTestId('photo', hidden) as unknown as Up | null; node; node = node.parent) found.push((StyleSheet.flatten(node.props.style as never) as { opacity?: number } | undefined)?.opacity);
      return !found.includes(0);
    };
    const small = pictures('t1').filter(({ props }) => props.testID === 'window-small');
    await fireEvent(small[0] as never, 'display');
    await fireEvent(small[1] as never, 'display');
    expect(shown()).toBe(false);
    await fireEvent(small[2] as never, 'display');
    expect(shown()).toBe(true);
  });
});

describe('which trip a tap on the words opens', () => {
  /** The row moved by `windows`, its scroll read as it is on the phone. */
  const slide = (windows: number) => fireEvent.scroll(screen.getByTestId('rail-list'), { nativeEvent: { contentOffset: { x: windows * 290, y: 0 } } });
  const reanimated = jest.requireMock<{ useAnimatedScrollHandler: (read: (event: unknown) => void) => unknown }>('react-native-reanimated');
  const takesTouches = () => ['a', 'b'].filter((id) => screen.getByTestId(`words-${id}`, hidden).props.pointerEvents !== 'none');
  beforeEach(() => {
    jest.spyOn(reanimated, 'useAnimatedScrollHandler').mockImplementation((read) => ({ nativeEvent }: { nativeEvent: unknown }) => read(nativeEvent));
    nativeMethods.measureInWindow.mockImplementation((done: (...sides: number[]) => void) => done(0, 0, 1, 1));
  });
  afterEach(() => {
    jest.restoreAllMocks();
    nativeMethods.measureInWindow.mockReset();
  });

  it("is the front one: the next trip's unseen words lie over them and take no touches, before and after a slide", async () => {
    const onOpen = jest.fn();
    const [a, b] = [trip('a', 'Amalfi'), trip('b', 'Bali')];
    await renderWithTheme(rail([a, b], { onOpen }));
    await artArrives();
    const opened = () => onOpen.mock.calls.map(([open]) => open.trip.tripId);
    const tapBoth = async () => {
      onOpen.mockClear();
      // Each name is drawn large under its own window; the second also stands small beside the first.
      for (const id of ['a', 'b']) await fireEvent.press(within(screen.getByTestId(`words-${id}`, hidden)).getByText(id === 'a' ? 'Amalfi' : 'Bali', hidden));
    };
    expect(takesTouches()).toEqual(['a']);
    await tapBoth();
    expect(opened()).toEqual(['a']);

    await slide(1);
    expect(takesTouches()).toEqual(['b']);
    await tapBoth();
    expect(opened()).toEqual(['b']);

    await slide(0);
    expect(takesTouches()).toEqual(['a']);
  });

  it('is never one whose words are not showing, while the row slides', async () => {
    await renderWithTheme(rail([trip('a', 'Amalfi'), trip('b', 'Bali')]));
    for (const [at, touched] of [[0.2, ['a']], [0.5, []], [0.8, ['b']]] as const) {
      await slide(at);
      expect(takesTouches()).toEqual(touched);
    }
  });

  it('gives touches to the small name of the next trip only, and to none while the row slides', async () => {
    const onOpen = jest.fn();
    await renderWithTheme(rail([trip('a', 'Amalfi'), trip('b', 'Bali'), trip('c', 'Corfu')], { onOpen }));
    await artArrives();
    /** The trips that open from their small names. */
    const open = async () => {
      onOpen.mockClear();
      for (const [id, name] of [['b', 'Bali'], ['c', 'Corfu']] as const) {
        const own = within(screen.getByTestId(`words-${id}`, hidden)).getByText(name, hidden);
        await fireEvent.press(screen.getAllByText(name, hidden).find((text) => text !== own)!);
      }
      return onOpen.mock.calls.map(([opened]) => opened.trip.tripId);
    };
    for (const [at, opens] of [[0, ['b']], [0.5, []], [1, ['c']], [2, []], [0, ['b']]] as const) {
      await slide(at);
      await artArrives();
      expect([at, await open()]).toEqual([at, opens]);
    }
  });

  it('says the small name to no screen reader: its window is the one button of the trip', async () => {
    await renderWithTheme(rail([trip('a', 'Amalfi'), trip('b', 'Bali')]));
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.queryByText('Bali')).toBeNull();
    expect(screen.getAllByText('Bali', hidden)).toHaveLength(2);
    type Node = { parent: Node | null; props: Record<string, unknown> };
    for (const text of screen.getAllByText('Bali', hidden)) {
      const above = [];
      for (let node = (text as unknown as Node).parent; node; node = node.parent) above.push(node.props);
      expect(above.some((props) => props.accessible === true || props.focusable === true || props.accessibilityRole === 'button')).toBe(false);
      expect(above.some((props) => props.accessibilityElementsHidden === true && props.importantForAccessibility === 'no-hide-descendants')).toBe(true);
    }
  });

  it("ends each window's button where the words begin, so the words of the trip before it are not under it", async () => {
    await renderWithTheme(rail([trip('a', 'Amalfi'), trip('b', 'Bali')]));
    const { height, words } = windowSizes({ height: 874, large: false, width: 402 });
    const heights = [];
    type Node = { parent: Node | null; props: { style?: unknown } };
    for (let node = screen.getByTestId('window-b') as unknown as Node | null; node; node = node.parent) heights.push((StyleSheet.flatten(node.props.style as never) as { height?: number } | undefined)?.height);
    expect(heights).toContain(height - words);
    expect(heights).not.toContain(height);
  });

  it("lets a touch on a place through to the words of the trip before it, in the list's own box too", async () => {
    await renderWithTheme(rail([trip('a', 'Amalfi'), trip('b', 'Bali')]));
    type Node = { parent: Node | null; props: { pointerEvents?: string } };
    for (const id of ['a', 'b']) {
      const place = (screen.getByTestId(`words-${id}`, hidden) as unknown as Node).parent;
      expect([place?.props.pointerEvents, place?.parent?.props.pointerEvents]).toEqual(['box-none', 'box-none']);
    }
  });

  it('still reads every trip to a screen reader', async () => {
    await renderWithTheme(rail([trip('a', 'Amalfi'), trip('b', 'Bali')]));
    expect(screen.getAllByRole('button').map((button) => button.props.accessibilityLabel.split(',')[0])).toEqual(['Amalfi', 'Bali']);
  });
});

describe('a finger that moves a little on the words', () => {
  type Node = { parent: Node | null; props: Record<string, unknown> };
  type Point = readonly [x: number, y: number];
  const phone402 = { height: 874, width: 402 };
  const FRAME = 20;
  const WORDS_TOP = 517;
  const setText = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...device, ...phone402, fontScale }, window: { ...phone, ...phone402, fontScale } }));

  /** Where the words' button and its words are on the phone: the box starts with the words' own room, and ends before a long line does. */
  const layout = (large: boolean) => {
    const { nextNamed, pitch, words } = windowSizes({ ...phone402, large });
    return {
      box: { height: (large ? 300 : 95) + words, left: 0, top: WORDS_TOP, width: nextNamed ? pitch + FRAME : phone402.width },
      // A title's clear room on iPhone reaches over the words' top.
      nameTop: [FRAME + 30, WORDS_TOP - 14] as Point,
      wordsRight: [phone402.width - FRAME - 4, WORDS_TOP + words + 30] as Point,
    };
  };

  /** A touch on the front trip's words, through React Native's own press code and the box it would measure. */
  const touch = async (box: ReturnType<typeof layout>['box'], path: readonly Point[], end: 'onResponderRelease' | 'onResponderTerminate') => {
    const host = { measure: (done: (...sides: number[]) => void) => done(0, 0, box.width, box.height, box.left, box.top) };
    let node = within(screen.getByTestId('words-t1', hidden)).getByText('Amalfi Coast', hidden) as unknown as Node;
    while (!node.props.onResponderGrant) node = node.parent!;
    const send = (name: string, [pageX, pageY]: Point) =>
      act(async () => (node.props[name] as (event: unknown) => void)({ currentTarget: host, nativeEvent: { changedTouches: [], pageX, pageY, timestamp: 1, touches: [{ pageX, pageY }] }, persist: () => undefined, target: host }));
    await send('onResponderGrant', path[0]!);
    for (const point of path.slice(1)) await send('onResponderMove', point);
    // The row asks for the touch when it starts to slide; the words must give it up.
    if (end === 'onResponderTerminate') expect((node.props.onResponderTerminationRequest as () => boolean)()).toBe(true);
    await send(end, path.at(-1)!);
  };

  const onOpen = jest.fn();
  beforeEach(() => {
    onOpen.mockClear();
    nativeMethods.measureInWindow.mockImplementation((done: (...sides: number[]) => void) => done(0, 0, 1, 1));
  });
  afterEach(async () => {
    nativeMethods.measureInWindow.mockReset();
    await setText(1);
  });

  describe.each([
    ['normal', 1],
    ['the largest', 3.1],
  ])('at %s text size', (_name, fontScale) => {
    const spots = layout(fontScale > 1);
    beforeEach(async () => {
      await setText(fontScale);
      await renderWithTheme(rail([trip('t1', 'Amalfi Coast'), trip('t2', 'Bali')], { onOpen }));
      await artArrives();
    });

    it.each([
      ['the top of the name', spots.nameTop],
      ['the right of the dates', spots.wordsRight],
    ] as const)('opens the trip from %s', async (_spot, [x, y]) => {
      await touch(spots.box, [[x, y], [x + 2, y - 10]], 'onResponderRelease');
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onOpen.mock.calls[0]![0].trip.tripId).toBe('t1');
    });

    it('does not open a trip when the row slides under the finger', async () => {
      const [x, y] = spots.wordsRight;
      await touch(spots.box, [[x, y], [x - 6, y], [x - 60, y]], 'onResponderTerminate');
      expect(onOpen).not.toHaveBeenCalled();
    });
  });
});

describe('opening a trip from its window', () => {
  const inside = { height: 200, width: 100, x: 40, y: 90 };
  beforeEach(() => {
    jest.useFakeTimers();
    nativeMethods.measureInWindow.mockImplementation((done: (...sides: number[]) => void) => done(inside.x, inside.y, inside.width, inside.height));
  });
  afterEach(() => {
    nativeMethods.measureInWindow.mockReset();
    jest.useRealTimers();
  });

  it('opens at once when the window is drawn, by its words too', async () => {
    const onOpen = jest.fn();
    await renderWithTheme(rail([bali], { onOpen }));
    await artArrives();
    await fireEvent.press(screen.getByRole('button'));
    await fireEvent.press(screen.getByText('Bali', hidden));
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onOpen.mock.calls[0]![0]).toMatchObject({ rect: inside, trip: bali });
  });

  it('keeps a tap that comes before the window is drawn, and opens the trip once as it arrives', async () => {
    const onOpen = jest.fn();
    await renderWithTheme(rail([bali], { onOpen }));
    await fireEvent.press(screen.getByRole('button'));
    await fireEvent.press(screen.getByRole('button'));
    expect(onOpen).not.toHaveBeenCalled();
    await artArrives();
    expect(onOpen).toHaveBeenCalledTimes(1);
    await act(async () => jest.advanceTimersByTime(DRAWN_WAIT_MS));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('never loses a tap to a picture that does not arrive', async () => {
    const onOpen = jest.fn();
    await renderWithTheme(rail([bali], { onOpen }));
    await fireEvent.press(screen.getByRole('button'));
    await act(async () => jest.advanceTimersByTime(DRAWN_WAIT_MS));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('opens one trip when two windows are tapped before either is drawn: the first', async () => {
    const onOpen = jest.fn();
    await renderWithTheme(rail([trip('a', 'Amalfi'), trip('b', 'Bali')], { onOpen }));
    await fireEvent.press(screen.getByTestId('window-a'));
    await fireEvent.press(screen.getByTestId('window-b'));
    await artArrives();
    await act(async () => jest.advanceTimersByTime(DRAWN_WAIT_MS));
    expect(onOpen.mock.calls.map(([open]) => open.trip.tripId)).toEqual(['a']);
  });

  it('never opens a trip after its window has gone, however late the pictures are', async () => {
    const onOpen = jest.fn();
    const view = await renderWithTheme(rail([bali], { onOpen }));
    await fireEvent.press(screen.getByRole('button'));
    expect(tapWaits()).toBe(true);
    await view.unmount();
    expect(tapWaits()).toBe(false);
    await act(async () => jest.advanceTimersByTime(DRAWN_WAIT_MS));
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('forgets a tap whose window goes away, and takes the next one', async () => {
    const onOpen = jest.fn();
    const view = await renderWithTheme(rail([bali], { onOpen }));
    await fireEvent.press(screen.getByRole('button'));
    await view.unmount();
    await renderWithTheme(rail([bali], { onOpen }));
    await fireEvent.press(screen.getByRole('button'));
    await artArrives();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
