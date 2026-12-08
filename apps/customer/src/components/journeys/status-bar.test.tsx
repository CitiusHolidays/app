import { renderHook } from '@testing-library/react-native';

import { useHeldWhileCovered } from './status-bar';

let mockFocused = true;
type Style = 'dark' | 'light';
const useHeld = ({ style }: { style: Style }) => useHeldWhileCovered(style);
jest.mock('expo-router', () => ({ useIsFocused: () => mockFocused }));

describe("the tabs' status-bar style under another screen", () => {
  beforeEach(() => {
    mockFocused = true;
  });

  it('follows the surface while the tabs are in front', async () => {
    const { rerender, result } = await renderHook(useHeld, { initialProps: { style: 'light' as Style } });
    expect(result.current).toBe('light');
    await rerender({ style: 'dark' });
    expect(result.current).toBe('dark');
  });

  // Journeys going out of focus as a trip opens over it says the photo is no longer under the
  // bar; applied, that dark style would win over the trip's light icons on its photo.
  it('stands still while a trip covers them, then follows again once they are back', async () => {
    const { rerender, result } = await renderHook(useHeld, { initialProps: { style: 'light' as Style } });
    mockFocused = false;
    await rerender({ style: 'dark' });
    expect(result.current).toBe('light');
    mockFocused = true;
    await rerender({ style: 'dark' });
    expect(result.current).toBe('dark');
  });
});
