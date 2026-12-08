import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

// One launch per app process, so one launch per test file.
import { revealApp, SPLASH_OUT_MS, useLaunchGone } from './launch';

jest.mock('expo-splash-screen', () => ({ hideAsync: jest.fn(async () => undefined), preventAutoHideAsync: jest.fn(async () => undefined), setOptions: jest.fn() }));

const SplashScreen = jest.requireMock<{ hideAsync: jest.Mock; setOptions: jest.Mock }>('expo-splash-screen');

// Read before any test clears the mocks: it is set once, when the module loads.
const splashOptions = SplashScreen.setOptions.mock.calls[0]?.[0] as unknown;

describe('launch splash', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    SplashScreen.hideAsync.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  it('fades out within the short exit budget on both platforms', () => {
    expect(SPLASH_OUT_MS).toBeLessThanOrEqual(150);
    expect(splashOptions).toEqual({ duration: SPLASH_OUT_MS, fade: true });
  });

  it('goes once, and first screens start their entrance only after it has finished leaving (S6)', async () => {
    function Entrance() {
      return <Text>{useLaunchGone() ? 'Entrance started' : 'Entrance held'}</Text>;
    }
    await render(<Entrance />);
    expect(screen.getByText('Entrance held')).toBeOnTheScreen();
    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();

    await act(async () => revealApp());
    await act(async () => revealApp());
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    // The splash is still fading: an entrance started now would play under it.
    await act(async () => jest.advanceTimersByTime(SPLASH_OUT_MS - 1));
    expect(screen.getByText('Entrance held')).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTime(1));
    expect(screen.getByText('Entrance started')).toBeOnTheScreen();
  });
});
