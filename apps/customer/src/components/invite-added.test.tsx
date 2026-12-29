import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { Dimensions, StyleSheet } from 'react-native';

import { customerTheme, ThemeProvider } from '@citius/ui';

import { darkTheme, lightColoursDrawn } from '@/test/render';

import { AddedMoment } from './invite-added';

const shown = (node: React.ReactElement) =>
  render(
    <ThemeProvider theme={customerTheme}>{node}</ThemeProvider>
  );

jest.mock('expo-router', () => ({ router: { canDismiss: () => false, replace: jest.fn() } }));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 34, left: 0, right: 0, top: 62 }) }));
jest.mock('@/i18n/i18n', () => {
  const { en } = jest.requireActual('@/i18n/locales/en');
  return {
    useI18n: () => ({
      t: (key: string, vars: Record<string, string> = {}) =>
        (en[key] as string).replace(/\{(\w+)\}/g, (_match: string, name: string) => vars[name] ?? ''),
    }),
  };
});
jest.mock('@citius/ui', () => {
  const { View } = jest.requireActual('react-native');
  // Each entrance wrapper is marked, so a test can see what moves and what is there from frame 0.
  const Rise = (props: object) => <View {...props} testID="rise" />;
  return { ...jest.requireActual('@citius/ui'), Icon: () => null, Pop: View, Rise };
});

const { router } = jest.requireMock<{ router: { replace: jest.Mock } }>('expo-router');
const { haptic } = jest.requireMock<{ haptic: jest.Mock }>('@citius/ui/src/haptics');

describe('invite added moment', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    router.replace.mockClear();
    haptic.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  it('celebrates once, then opens the trip by itself', async () => {
    await shown(<AddedMoment destination="Bali" tripId="trip-1" />);
    expect(haptic).toHaveBeenCalledTimes(1);
    expect(haptic).toHaveBeenCalledWith('success');
    expect(screen.getByText('Bali is in your trips now.')).toBeOnTheScreen();
    expect(router.replace).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(1800));
    expect(router.replace).toHaveBeenCalledWith({ params: { id: 'trip-1' }, pathname: '/trip/[id]' });
  });

  it('scrolls when it is taller than the phone, from clear of the clock, and is centred when it is not', async () => {
    await shown(<AddedMoment destination="Bali" tripId="trip-1" />);
    const { props } = screen.getByTestId('added');
    expect(props.scrollEnabled).not.toBe(false);
    // Grows with its words, never held to the phone's height: a fixed height would push the badge off the top.
    const { flex, flexGrow } = StyleSheet.flatten(props.contentContainerStyle);
    expect({ flex, flexGrow }).toEqual({ flex: undefined, flexGrow: 1 });
    const [above, words, below] = (screen.getByTestId('added').children[0] as ReturnType<typeof screen.getByTestId>).children.map((node) => StyleSheet.flatten((node as ReturnType<typeof screen.getByTestId>).props.style));
    expect(words).toMatchObject({ flexGrow: 1, justifyContent: 'center' });
    expect(above!.height).toBeGreaterThan(62);
    expect(below!.height).toBeGreaterThan(34);
  });

  it('keeps "Documents" on its card at the largest text on a narrow phone, and the lines around it at its size', async () => {
    const window = Dimensions.get('window');
    await act(async () => Dimensions.set({ screen: { ...window, fontScale: 3.1, width: 360 }, window: { ...window, fontScale: 3.1, width: 360 } }));
    await shown(<AddedMoment destination="Bali" tripId="trip-1" />);
    const { maxFontSizeMultiplier } = screen.getByText('Documents').props;
    // 360 less the page's and the card's edges, the mark and its gap: 258 points for the word.
    expect(maxFontSizeMultiplier).toBeLessThan(3.1);
    expect(maxFontSizeMultiplier).toBeGreaterThan(2);
    // The other three lines are the same size, not each as large as its own words allow.
    const others = ['Day-by-day plan', 'Who to call', 'Updates'].map((line) => screen.getByText(line).props.maxFontSizeMultiplier);
    expect(others).toEqual([maxFontSizeMultiplier, maxFontSizeMultiplier, maxFontSizeMultiplier]);
    await act(async () => Dimensions.set({ screen: window, window }));
  });

  it('has the button there to tap on the first frame: only the title and its line rise', async () => {
    await shown(<AddedMoment destination="Bali" tripId="trip-1" />);
    expect(screen.getAllByTestId('rise')).toHaveLength(2);
    let node = screen.getByRole('button', { name: 'Open trip' }).parent;
    while (node) {
      expect(node.props.testID).not.toBe('rise');
      node = node.parent;
    }
    await fireEvent.press(screen.getByRole('button', { name: 'Open trip' }));
    expect(router.replace).toHaveBeenCalledWith({ params: { id: 'trip-1' }, pathname: '/trip/[id]' });
    expect(screen.getByText('Documents')).toBeOnTheScreen();
  });

  it('does not promise a trip that is not open in the app yet: no ticks, Close goes to Journeys', async () => {
    await shown(<AddedMoment destination={null} tripId={null} />);
    expect(screen.queryByText('Documents')).toBeNull();
    expect(screen.getByText(/open it in the app before you travel/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(router.replace).toHaveBeenCalledWith('/');
  });

  it('draws from the dark tokens alone in the dark', async () => {
    await render(
      <ThemeProvider theme={darkTheme}>
        <AddedMoment destination="Bali" tripId="trip-1" />
      </ThemeProvider>
    );
    expect(lightColoursDrawn()).toEqual([]);
  });
});
