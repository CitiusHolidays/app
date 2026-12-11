import { act, render, screen } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import { Text, ThemeProvider } from './primitives';
import { staffTheme } from './tokens';

const window = Dimensions.get('window');

async function setWindow(change: Partial<typeof window>) {
  await act(async () => Dimensions.set({ screen: { ...window, ...change }, window: { ...window, ...change } }));
}

afterEach(async () => {
  await setWindow({});
});

async function renderText() {
  await render(
    <ThemeProvider theme={staffTheme}>
      <Text testID="words">Expenses</Text>
      <Text testID="display" variant="title">
        Kerala backwaters
      </Text>
    </ThemeProvider>,
  );
}

describe('a text size change while a screen is open (S6)', () => {
  it('lays out text already on screen again at the new size, without a restart', async () => {
    // iOS keeps a mounted paragraph's measured size when only the text size changes (React Native
    // 0.88 Fabric), so each text is drawn afresh at the new size.
    await renderText();
    const before = { display: screen.getByTestId('display'), words: screen.getByTestId('words') };
    await setWindow({ fontScale: 2.143 });
    expect(screen.getByTestId('words')).not.toBe(before.words);
    expect(screen.getByTestId('display')).not.toBe(before.display);
    expect(screen.getByText('Expenses')).toBeOnTheScreen();
  });

  it('leaves text alone when the window changes but the text size does not', async () => {
    await renderText();
    const before = screen.getByTestId('words');
    await setWindow({ width: window.width - 40 });
    expect(screen.getByTestId('words')).toBe(before);
  });
});
