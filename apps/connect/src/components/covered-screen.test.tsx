import { render, screen } from '@testing-library/react-native';
import { Platform, Text } from 'react-native';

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
    const view = await render(
      <CoveredScreen>
        <Text>Trip</Text>
      </CoveredScreen>,
    );
    expect(screen.getByTestId('covered-screen').props.importantForAccessibility).toBe('auto');

    mockFocused = false;
    await view.rerender(
      <CoveredScreen>
        <Text>Trip</Text>
      </CoveredScreen>,
    );
    // Out of the accessibility tree: the trip's words are gone for TalkBack.
    expect(screen.queryByText('Trip')).toBeNull();
    expect(screen.getByTestId('covered-screen', { includeHiddenElements: true }).props.importantForAccessibility).toBe('no-hide-descendants');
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
