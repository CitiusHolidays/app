import { render, screen } from '@testing-library/react-native';
import { Platform, Pressable, Text } from 'react-native';

import { CoveredScreen } from './covered-screen';

let mockFocused = true;
jest.mock('expo-router', () => ({ useIsFocused: () => mockFocused }));

const originalOS = Platform.OS;
afterEach(() => {
  Platform.OS = originalOS;
  mockFocused = true;
});

describe('a screen under the Android passport viewer', () => {
  it('leaves TalkBack while the viewer covers it, and comes back when the viewer closes', async () => {
    Platform.OS = 'android';
    /** The tabs as the viewer finds them: a screen's words and the tab bar (drawn afresh each time). */
    const tabs = () => (
      <CoveredScreen>
        <Text>Trip</Text>
        <Pressable accessibilityRole="tab">
          <Text>Today</Text>
        </Pressable>
      </CoveredScreen>
    );
    const view = await render(tabs());
    expect(screen.getByTestId('covered-screen').props.importantForAccessibility).toBe('auto');

    mockFocused = false;
    await view.rerender(tabs());
    // Out of the accessibility tree: the trip's words and the tabs are gone for TalkBack.
    expect(screen.queryByText('Trip')).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Today' })).toBeNull();
    expect(screen.getByTestId('covered-screen', { includeHiddenElements: true }).props.importantForAccessibility).toBe('no-hide-descendants');

    // The viewer closes: the tabs are in reach again.
    mockFocused = true;
    await view.rerender(tabs());
    expect(screen.getByTestId('covered-screen').props.importantForAccessibility).toBe('auto');
    expect(screen.getByText('Trip')).toBeOnTheScreen();
    expect(screen.getByRole('tab', { name: 'Today' })).toBeOnTheScreen();
  });

  it('is a plain pass-through on iOS, where the viewer is a sheet VoiceOver already treats as modal', async () => {
    Platform.OS = 'ios';
    mockFocused = false;
    await render(
      <CoveredScreen>
        <Text>Trip</Text>
      </CoveredScreen>,
    );
    expect(screen.queryByTestId('covered-screen')).toBeNull();
    expect(screen.getByText('Trip')).toBeTruthy();
  });
});
