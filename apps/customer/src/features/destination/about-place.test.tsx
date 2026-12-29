import type { DestinationInfo, DestinationSection, TripDetail } from '@citius/backend/customer';
import { act, fireEvent, screen, within, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, Dimensions, Linking, ScrollView, StyleSheet } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import AboutPlaceScreen from '@/app/trip/[id]/about';
import { seedDetail } from '@/specimens/seed';
import { darkTheme, lightColoursDrawn, renderWithTheme, themed } from '@/test/render';

import { AboutPlaceCard } from './about-place-card';

const mockPush = jest.fn();
let mockTrip: { data?: TripDetail | null; savedAt: number | null; status: string };
let mockOffline = false;

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: () => true, push: (...args: unknown[]) => mockPush(...args), replace: jest.fn() },
  Stack: { Screen: () => null },
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({ id: 'trip-1' }),
}));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const i18n = createI18n(languageFor('en'));
  return { useI18n: () => i18n };
});
jest.mock('@/features/map/places-list', () => {
  const { KYOTO, namesOf } = jest.requireActual('@/test/places');
  return { findNames: async () => namesOf([KYOTO]) };
});
jest.mock('@/specimens/use-seeded-data', () => ({ useTripData: () => ({ offline: mockOffline, summary: mockTrip.data?.trip, trip: mockTrip }) }));

const seed = seedDetail('seed-japan', new Date(2026, 11, 8, 12).getTime())!;
const japan = seed.destinationInfo!;
const withInfo = (info: Partial<DestinationInfo>): TripDetail => ({ ...seed, destinationInfo: { ...japan, intro: '', tripNote: null, ...info } });
const only = (section: Partial<DestinationSection>) => withInfo({ sections: [{ body: '', kind: 'money', title: 'Section', ...section }] });
const { destinationInfo: _dropped, ...without } = seed;

async function show(data: TripDetail | null | undefined, status = 'live') {
  mockTrip = { data, savedAt: status === 'saved' ? 1 : null, status };
  await renderWithTheme(<AboutPlaceScreen />);
}

const window = { ...Dimensions.get('window'), height: 874, width: 402 };
const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));

let opened: jest.SpyInstance;
beforeEach(async () => {
  await textSize(1);
  mockOffline = false;
  mockPush.mockClear();
  opened = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('the card on the trip page', () => {
  it('names the place and what there is to read, and opens the page', async () => {
    await renderWithTheme(<AboutPlaceCard detail={seed} />);
    expect(screen.getByText('About Japan')).toBeOnTheScreen();
    expect(screen.getByText('Getting around, money, food, useful words and emergency numbers')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /^About Japan/ }));
    expect(mockPush).toHaveBeenCalledWith({ params: { id: 'seed-japan' }, pathname: '/trip/[id]/about' });
  });

  it('draws nothing for a trip with no information', async () => {
    await renderWithTheme(<AboutPlaceCard detail={without} />);
    expect(screen.queryByTestId('about-place')).toBeNull();
    expect(screen.queryByText(/About/)).toBeNull();
  });
});

describe('the page about the place', () => {
  it('opens with the welcome and the note for this trip, and emergency numbers as the first chip', async () => {
    await show(seed);
    expect(screen.getByText(japan.intro)).toBeOnTheScreen();
    expect(screen.getByText('For this trip')).toBeOnTheScreen();
    expect(screen.getAllByRole('button').map((button) => button.props.accessibilityLabel).slice(0, 3)).toEqual(['Back', 'Emergency numbers', 'Getting around']);
  });

  it('calls a number without its spaces, dashes and brackets', async () => {
    await show(only({ kind: 'emergencyNumbers', rows: [{ label: 'Tourist help line', value: '+81 (50) 3816-2787' }] }));
    expect(screen.getByText('+81 (50) 3816-2787')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Call Tourist help line' }));
    expect(opened).toHaveBeenCalledWith('tel:+815038162787');
  });

  it('shows emergency words with no rows as text, with nothing to call', async () => {
    await show(only({ body: 'Police: 110\nAmbulance: 119', kind: 'emergencyNumbers' }));
    expect(screen.getByText('Police: 110\nAmbulance: 119')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Call/ })).toBeNull();
  });

  it('shows a value that is no number, with nothing to call', async () => {
    await show(only({ kind: 'emergencyNumbers', rows: [{ label: 'Police', value: '110 or 112' }] }));
    expect(screen.getByText('110 or 112')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Call/ })).toBeNull();
    // It can be copied, and the line is still read as one.
    expect(screen.getByText('110 or 112').props).toMatchObject({ importantForAccessibility: 'no', selectable: true });
    expect(screen.getByLabelText('Police, 110 or 112').props.accessible).toBe(true);
  });

  it('leads a word pair with the word to say, on the baseline of its meaning', async () => {
    await show(seed);
    const word = screen.getByText('Arigato gozaimasu');
    expect(StyleSheet.flatten(word.props.style)).toMatchObject({ alignSelf: 'baseline' });
    expect(within(word.parent!).getByText('Thank you')).toBeOnTheScreen();
  });

  it('puts the meaning under the word at a large text size', async () => {
    await textSize(2);
    await show(seed);
    expect(StyleSheet.flatten(screen.getByText('Arigato gozaimasu').parent!.props.style)?.flexDirection).toBeUndefined();
  });

  it('shows a kind it does not know as a plain section, its rows with nothing to call', async () => {
    await show(only({ body: 'Cold and dry.', kind: 'weather', rows: [{ label: 'Coldest month', value: '01' }], title: 'Weather' }));
    expect(screen.getByRole('header', { name: 'Weather' })).toBeOnTheScreen();
    expect(screen.getByText('Cold and dry.')).toBeOnTheScreen();
    expect(screen.getByText('Coldest month')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Call/ })).toBeNull();
  });

  it('shows places under an empty body and opens each in maps, but for one whose town is not certain', async () => {
    await show(only({ kind: 'places', places: [{ mapQuery: 'Nishiki Market, Kyoto', name: 'Nishiki Market' }, { mapQuery: 'Kyoto Station', name: 'Kyoto Station' }], title: 'Places' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Find Nishiki Market in Maps' }));
    await waitFor(() => expect(opened).toHaveBeenCalledWith(expect.stringMatching(/=Nishiki%20Market%2C%20Kyoto&\w+=35\.01160,135\.76810/)));
    expect(screen.getByText('Kyoto Station')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Find Kyoto Station in Maps' })).toBeNull();
  });

  it('draws the places of an emergency section too, with nothing else in it', async () => {
    await show(only({ kind: 'emergencyNumbers', places: [{ mapQuery: 'University Hospital, Kyoto', name: 'University hospital' }, { mapQuery: ' ', name: 'The hotel desk' }], title: 'Nearest help' }));
    expect(screen.getByText('University hospital')).toBeOnTheScreen();
    expect(screen.getByText('The hotel desk')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /hotel desk/ })).toBeNull();
    await fireEvent.press(await screen.findByRole('button', { name: 'Find University hospital in Maps' }));
    await waitFor(() => expect(opened).toHaveBeenCalledWith(expect.stringMatching(/University%20Hospital%2C%20Kyoto&/)));
  });

  it('shows two numbers in one value as text, with nothing to call', async () => {
    await show(only({ kind: 'emergencyNumbers', rows: [{ label: 'Police or ambulance', value: '100-112' }] }));
    expect(screen.getByText('100-112')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Call/ })).toBeNull();
  });

  it('draws sections, rows and places that repeat, each on its own', async () => {
    const complained = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const twice = <T,>(item: T) => [item, item];
    await show(
      withInfo({
        sections: [
          ...twice({ body: 'Bring gloves.', kind: 'tips', title: 'Tips' }),
          { body: '', kind: 'emergencyNumbers', places: twice({ mapQuery: 'Clinic', name: 'Clinic' }), rows: twice({ label: 'Police', value: '110' }), title: 'Help' },
          { body: '', kind: 'usefulWords', places: twice({ mapQuery: 'Market', name: 'Market' }), rows: twice({ label: 'Hello', value: 'Konnichiwa' }), title: 'Words' },
        ],
      })
    );
    for (const words of ['Bring gloves.', 'Clinic', '110', 'Market', 'Konnichiwa']) expect(screen.getAllByText(words)).toHaveLength(2);
    expect(complained).not.toHaveBeenCalled();
  });

  it('holds the place of the page while the trip is on its way, and says nothing is missing', async () => {
    await show(undefined, 'loading');
    expect(screen.getByLabelText('Loading')).toBeOnTheScreen();
    expect(screen.queryByText(/published anything|saved on this phone/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Back' })).toBeOnTheScreen();
  });

  it('reads whole from the saved trip offline, and says it is offline', async () => {
    mockOffline = true;
    await show(seed, 'saved');
    expect(screen.getByText('Konnichiwa')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Call Police' })).toBeOnTheScreen();
    expect(screen.getByText(/^Offline/)).toBeOnTheScreen();
  });

  it('says so when there is nothing to read: no information, nothing saved, or no such trip', async () => {
    await show(without);
    expect(screen.getByText('Nothing here yet')).toBeOnTheScreen();
    await act(async () => screen.unmount());
    await show(undefined, 'unavailable');
    expect(screen.getByText(/Connect to the internet/)).toBeOnTheScreen();
    await act(async () => screen.unmount());
    await show(null);
    expect(screen.getByText(/^You can.t open this trip$/)).toBeOnTheScreen();
  });

  it('draws from the dark theme alone at night', async () => {
    mockTrip = { data: seed, savedAt: null, status: 'live' };
    await renderWithTheme(<AboutPlaceScreen />, darkTheme);
    // The call buttons are white by day and by night.
    expect(lightColoursDrawn().filter((colour) => !colour.endsWith(darkTheme.color.light))).toEqual([]);
  });
});

describe('its chips and the scroll', () => {
  type Handlers = Record<'onBeginDrag' | 'onEndDrag' | 'onScroll', (event: { contentOffset: { y: number } }) => void>;
  let handlers: Handlers;
  let react: () => void;
  let scrollTo: jest.SpyInstance;

  // The insets of `renderWithTheme`: the header is 354 under a 47 clock, the sheet laps it by 32 and
  // its words start 26 down; the bar is the clock, 4, a 48 button and 8.
  const SHEET = 47 + 354 - 32 + 26;
  const BAR = 47 + 4 + 48 + 8;
  const CHIPS = 64;

  beforeEach(() => {
    // Jest's Reanimated runs no scroll handler and no reaction: these run by hand.
    jest.spyOn(Reanimated, 'useAnimatedScrollHandler').mockImplementation(((given: Handlers) => {
      if ('onBeginDrag' in given) handlers = given;
      return () => undefined;
    }) as never);
    let before: unknown = null;
    jest.spyOn(Reanimated, 'useAnimatedReaction').mockImplementation(((prepare: () => unknown, run: (now: unknown, was: unknown) => void) => {
      react = () => {
        const now = prepare();
        run(now, before);
        before = now;
      };
    }) as never);
    scrollTo = jest.spyOn(ScrollView.prototype as never, 'scrollTo' as never).mockImplementation((() => undefined) as never) as jest.SpyInstance;
  });

  const layout = (box: { x?: number; y?: number; height?: number }) => ({ nativeEvent: { layout: { height: 100, width: 350, x: 0, y: 0, ...box } } });
  const laidOut = (role: 'button' | 'header', name: string) => {
    let node = screen.getByRole(role, { name }).parent;
    while (node && !node.props.onLayout) node = node.parent;
    return node!;
  };
  const placeSections = async (tops: Record<string, number>) => {
    for (const [name, y] of Object.entries(tops)) await fireEvent(laidOut('header', name), 'layout', layout({ y }));
  };
  const scroll = (y: number) =>
    act(async () => {
      handlers.onScroll({ contentOffset: { y } });
      react();
    });
  const chip = (name: string) => screen.getByRole('button', { name });
  const lit = () => screen.getAllByRole('button').filter((button) => button.props.accessibilityState?.selected).map((button) => button.props.accessibilityLabel);

  async function open() {
    await show(seed);
    await fireEvent(screen.getByTestId('about-chips'), 'layout', layout({ height: CHIPS, y: 200 }));
    await placeSections({ 'Getting around': 264, Money: 420, 'Useful words': 900, 'Emergency numbers': 1200, Places: 1400 });
    await measure(PAGE);
    scrollTo.mockClear();
  }
  /** The page's height, on a phone 874 tall. */
  const measure = async (content: number) => {
    await fireEvent(screen.getByTestId('about-page'), 'layout', layout({ height: 874 }));
    await fireEvent(screen.getByTestId('about-page'), 'contentSizeChange', 402, content);
  };
  /** Long enough for every section to come up. */
  const PAGE = 9000;

  it('jumps so the section starts just under the bar and the chips', async () => {
    await open();
    await fireEvent.press(chip('Useful words'));
    expect(scrollTo).toHaveBeenCalledWith({ animated: true, y: SHEET + 900 - BAR - CHIPS - 10 });
  });

  it('jumps with no animation under reduced motion', async () => {
    jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
    await open();
    await fireEvent.press(chip('Useful words'));
    expect(scrollTo).toHaveBeenCalledWith({ animated: false, y: SHEET + 900 - BAR - CHIPS - 10 });
  });

  it.each([true, false])('moves a screen reader to the section only when one is on: %s', async (on) => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(on);
    // React Native's own Jest setup already stands in for this one, and keeps earlier calls.
    const sent = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockClear().mockImplementation(() => undefined);
    await open();
    await fireEvent.press(chip('Useful words'));
    await act(async () => undefined);
    const heading = { props: expect.objectContaining({ accessibilityRole: 'header', children: expect.arrayContaining([expect.objectContaining({ props: expect.objectContaining({ children: 'Useful words' }) })]) }) };
    expect(sent.mock.calls).toEqual(on ? [[expect.objectContaining(heading), 'focus']] : []);
  });

  const drag = (event: 'onBeginDrag' | 'onEndDrag') => act(async () => handlers[event]({ contentOffset: { y: 0 } }));

  it('keeps a tapped chip lit until the reader moves the page', async () => {
    await open();
    await scroll(SHEET + 420 - BAR - CHIPS);
    expect(lit()).toEqual(['Money']);
    await fireEvent.press(chip('Places'));
    await scroll(SHEET + 900 - BAR - CHIPS);
    expect(lit()).toEqual(['Places']);
    await drag('onBeginDrag');
    await scroll(SHEET + 901 - BAR - CHIPS);
    expect(lit()).toEqual(['Useful words']);
  });

  it('lights the last section at the end of the page, and the one before it on the way there and back', async () => {
    await open();
    const content = SHEET + 1660;
    const end = content - 874;
    await measure(content);
    await scroll(SHEET + 900 - BAR - CHIPS);
    expect(lit()).toEqual(['Useful words']);
    await scroll(end);
    expect(lit()).toEqual(['Places']);
    await scroll(end - 35);
    expect(lit()).toEqual(['Emergency numbers']);
    await scroll(SHEET + 900 - BAR - CHIPS);
    expect(lit()).toEqual(['Useful words']);
  });

  it('keeps a tapped chip lit when its section cannot come higher, through a pull that moves nothing', async () => {
    await open();
    const content = SHEET + 1660;
    await measure(content);
    await fireEvent.press(chip('Emergency numbers'));
    await scroll(content - 874);
    expect(lit()).toEqual(['Emergency numbers']);
    await drag('onBeginDrag');
    await scroll(content - 874);
    await drag('onEndDrag');
    expect(lit()).toEqual(['Emergency numbers']);
    // Nor does the jump of the next tap count as the reader's own move.
    await fireEvent.press(chip('Getting around'));
    await scroll(SHEET + 420 - BAR - CHIPS);
    expect(lit()).toEqual(['Getting around']);
  });

  it('leaves the row where it is when an answer arrives with the same sections', async () => {
    await open();
    await fireEvent(laidOut('button', 'Money'), 'layout', layout({ x: 380 }));
    await scroll(SHEET + 420 - BAR - CHIPS);
    scrollTo.mockClear();
    mockTrip = { ...mockTrip, data: { ...seed, destinationInfo: { ...japan, sections: japan.sections.map((section) => ({ ...section })) } } };
    await act(async () => screen.rerender(themed(<AboutPlaceScreen />)));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('slides the row to the chip that is lit', async () => {
    await open();
    await fireEvent(laidOut('button', 'Money'), 'layout', layout({ x: 380 }));
    await scroll(SHEET + 420 - BAR - CHIPS);
    expect(scrollTo).toHaveBeenLastCalledWith({ animated: true, x: 360 });
  });

  it('holds the chips under the bar once the page has carried them there, but not at large text', async () => {
    const down = () => (StyleSheet.flatten(screen.getByTestId('about-chips').props.style).transform as { translateY: number }[])[0]!.translateY;
    await open();
    expect(down()).toBe(0);
    await scroll(SHEET + 200 - BAR + 300);
    expect(down()).toBe(300);
    await textSize(2);
    expect(down()).toBe(0);
  });

  it('still lights the last section when a live update takes away those after it, with none laid out again', async () => {
    await open();
    mockTrip = { ...mockTrip, data: { ...seed, destinationInfo: { ...japan, sections: japan.sections.slice(0, 2) } } };
    await act(async () => screen.rerender(themed(<AboutPlaceScreen />)));
    await scroll(5000);
    expect(lit()).toEqual(['Money']);
  });

  it('keeps its places right when a live update takes sections away', async () => {
    await open();
    await fireEvent.press(chip('Places'));
    const sections = japan.sections.filter(({ kind }) => kind === 'gettingAround' || kind === 'usefulWords');
    mockTrip = { ...mockTrip, data: { ...seed, destinationInfo: { ...japan, sections } } };
    await act(async () => screen.rerender(themed(<AboutPlaceScreen />)));
    // Only a section that moved is laid out again: "Useful words" is now the second, in a new place.
    await placeSections({ 'Useful words': 420 });
    await scroll(5000);
    expect(lit()).toEqual(['Useful words']);
    await fireEvent.press(chip('Getting around'));
    expect(scrollTo).toHaveBeenCalledWith({ animated: true, y: SHEET + 264 - BAR - CHIPS - 10 });
  });
});
