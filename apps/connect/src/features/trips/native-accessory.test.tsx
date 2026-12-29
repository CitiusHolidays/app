import { act, fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { useDockedClearance } from '@/lib/bottom-chrome';
import { renderWithTheme, withTheme } from '@/test/render';

import { NativeAccessoryContent } from './native-accessory';

let mockPath = '/';
let mockPlacement = 'regular';
let mockWords: object | null = {};
jest.mock('expo-router', () => ({ usePathname: () => mockPath }));
jest.mock('expo-router/native-tabs', () => ({ NativeTabs: { BottomAccessory: { usePlacement: () => mockPlacement } } }));
jest.mock('./today-accessory', () => ({ AccessoryContent: () => null, useAccessoryWords: () => mockWords }));

/** What a toast rises over. */
const Docked = () => <Text>{`docked:${useDockedClearance()}`}</Text>;
const bar = () => (
  <>
    <NativeAccessoryContent />
    <Docked />
  </>
);

describe('the bus bar iOS 26 draws over the tabs', () => {
  beforeEach(() => {
    mockPath = '/';
    mockPlacement = 'regular';
    mockWords = {};
  });

  it.each(['/', '/trip', '/expenses', '/inbox', '/me'])('keeps toasts clear of it on %s, whatever height the system gives it', async (path) => {
    mockPath = path;
    await renderWithTheme(bar());
    expect(screen.getByText('docked:56')).toBeOnTheScreen();
    await act(async () => fireEvent(screen.getByTestId('accessory-slot'), 'layout', { nativeEvent: { layout: { height: 63.4 } } }));
    expect(screen.getByText('docked:72')).toBeOnTheScreen();
  });

  it('keeps no room where it is not on screen: headcount, a sheet, a trip with no bar', async () => {
    const view = await renderWithTheme(bar());
    for (const path of ['/headcount', '/announce', '/expense-new']) {
      mockPath = path;
      await view.rerender(withTheme(bar()));
      expect(screen.getByText('docked:0')).toBeOnTheScreen();
    }
    mockPath = '/';
    mockWords = null;
    await view.rerender(withTheme(bar()));
    expect(screen.getByText('docked:0')).toBeOnTheScreen();
  });

  it('is counted once: the one-line copy beside the shrunk tab bar takes no room of its own', async () => {
    mockPlacement = 'inline';
    await renderWithTheme(bar());
    expect(screen.getByText('docked:0')).toBeOnTheScreen();
  });
});
