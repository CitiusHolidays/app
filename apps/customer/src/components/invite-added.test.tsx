import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { customerTheme, ThemeProvider } from '@citius/ui';

import { darkTheme, lightColoursDrawn } from '@/test/render';

import { AddedMoment } from './invite-added';

const shown = (node: React.ReactElement) =>
  render(
    <ThemeProvider theme={customerTheme}>{node}</ThemeProvider>
  );

jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));
jest.mock('@citius/ui/src/haptics', () => ({ haptic: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }) }));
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
  return { ...jest.requireActual('@citius/ui'), Icon: () => null, Pop: View, Rise, TopTint: () => <View /> };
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
