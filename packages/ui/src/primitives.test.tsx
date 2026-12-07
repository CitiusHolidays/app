import { fireEvent, render, screen } from '@testing-library/react-native';

import { Platform, StyleSheet } from 'react-native';

import { Button, faceStyle, StatusPill, Text, ThemeProvider } from './primitives';
import { type AppTheme, customerTheme, faces, staffTheme, themeForScript } from './tokens';

const themed = async (node: React.ReactElement, theme: AppTheme = staffTheme) =>
  render(<ThemeProvider theme={theme}>{node}</ThemeProvider>);
const styleOf = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style);

describe('ui primitives', () => {
  it('exposes a labelled button and treats busy as disabled', async () => {
    const onPress = jest.fn();
    await themed(<Button busy label="Save expense" onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Save expense' });
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('presses an enabled button', async () => {
    const onPress = jest.fn();
    await themed(<Button label="Sign in" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('gives status words, not only colour', async () => {
    await themed(<StatusPill kind="attention" label="No response" />);
    expect(screen.getByLabelText('No response')).toBeOnTheScreen();
  });

  it('caps only the answer figure for Dynamic Type', async () => {
    await themed(
      <>
        <Text variant="answer">12 of 14 here</Text>
        <Text>Body</Text>
      </>
    );
    expect(screen.getByText('12 of 14 here').props.maxFontSizeMultiplier).toBe(1.5);
    expect(screen.getByText('Body').props.maxFontSizeMultiplier).toBeUndefined();
  });

  it('gives display-face text the full width of its column, so Android cannot cut its last word', async () => {
    await themed(
      <>
        <Text variant="display">You’re all set</Text>
        <Text variant="title">Trip</Text>
        <Text>Body</Text>
        <Text style={{ alignSelf: 'center' }} variant="display">
          Chosen
        </Text>
      </>
    );
    expect(styleOf('You’re all set').alignSelf).toBe('stretch');
    expect(styleOf('Trip').alignSelf).toBe('stretch');
    expect(styleOf('Body').alignSelf).toBeUndefined();
    expect(styleOf('Chosen').alignSelf).toBe('center');
  });

  it('draws the role\'s face by PostScript name on iOS', async () => {
    await themed(
      <>
        <Text variant="display">Bali</Text>
        <Text>Body</Text>
      </>
    );
    expect(styleOf('Bali').fontFamily).toBe('Halant-SemiBold');
    expect(styleOf('Body').fontFamily).toBe('Allo-Regular');
  });

  it('keeps figures in Allo with tabular numbers when the script is Indic', async () => {
    await themed(
      <>
        <Text tabular variant="bodyStrong">
          3/5
        </Text>
        <Text variant="bodyStrong">दस्तावेज़</Text>
      </>,
      themeForScript(customerTheme, 'indic')
    );
    expect(styleOf('3/5')).toMatchObject({ fontFamily: 'Allo-SemiBold', fontVariant: ['tabular-nums'] });
    expect(styleOf('दस्तावेज़').fontFamily).toBe('NotoSansDevanagari-SemiBold');
  });

  it('names Android faces by family and weight, iOS faces by PostScript name', () => {
    const os = Platform.OS;
    try {
      Platform.OS = 'android';
      expect(faceStyle(faces.alloSemiBold)).toEqual({ fontFamily: 'Allo', fontWeight: '600' });
      Platform.OS = 'ios';
      expect(faceStyle(faces.alloSemiBold)).toEqual({ fontFamily: 'Allo-SemiBold' });
    } finally {
      Platform.OS = os;
    }
  });
});
