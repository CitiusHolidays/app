import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, render, screen } from '@testing-library/react-native';
import { Dimensions, Platform, type StyleProp, StyleSheet, Text as RNText, View, type ViewStyle } from 'react-native';

import { Icon, iconSize } from './icon';
import { Button, displayHeadroom, Text, ThemeProvider } from './primitives';
import { Avatar, Row } from './rows';
import { isLargeText, textScale } from './text-size';
import { customerTheme, staffTheme } from './tokens';

const ROOT = join(__dirname, '../../..');
const window = Dimensions.get('window');

async function textSize(fontScale: number, width = window.width) {
  await act(async () => Dimensions.set({ screen: { ...window, fontScale, width }, window: { ...window, fontScale, width } }));
}

afterEach(async () => {
  await textSize(window.fontScale);
});

describe('icons at large text sizes (C-M5)', () => {
  it('draws the Android glyph at its own size, whatever the phone font size', () => {
    // expo-symbols draws a Material Symbol as a Text glyph in a `size` box; without the patch the
    // glyph grew with the font scale and was cut by its own box (every icon at Android 2.0).
    const source = readFileSync(join(ROOT, 'node_modules/expo-symbols/build/SymbolView.js'), 'utf8');
    expect(source).toMatch(/allowFontScaling: false/);
  });

  it('keeps a fixed icon its size, and grows an icon set beside text with the text up to a cap', () => {
    expect(iconSize(20, 2, false)).toBe(20);
    expect(iconSize(20, 0.85, true)).toBe(20);
    expect(iconSize(20, 1.3, true)).toBe(26);
    expect(iconSize(20, 3.1, true)).toBe(32);
  });

  it('hides icons from screen readers: the control or row carries the name (C-S3)', async () => {
    await render(
      <ThemeProvider theme={customerTheme}>
        <View testID="holder">
          <Icon ios="star" md="star" />
        </View>
      </ThemeProvider>,
    );
    const icon = screen.getByTestId('holder', { includeHiddenElements: true }).children[0] as { props: Record<string, unknown> };
    expect(icon.props).toMatchObject({ accessibilityElementsHidden: true, accessible: false, importantForAccessibility: 'no-hide-descendants' });
  });
});

describe('large text', () => {
  it('counts text as large from 1.6, and sooner on a narrow phone', () => {
    expect(isLargeText(1.3, 390)).toBe(false);
    expect(isLargeText(1.65, 390)).toBe(true);
    // Android 1.3 on a 316 dp phone has as little room as 1.6 at the drawn width.
    expect(isLargeText(1.3, 316)).toBe(true);
    expect(isLargeText(1, 316)).toBe(false);
  });

  it('scales a role up to its own cap', () => {
    expect(textScale(3.1)).toBe(3.1);
    expect(textScale(3.1, 2)).toBe(2);
    expect(textScale(1.2, 2)).toBe(1.2);
  });

  it('stacks a row at large text, so its title keeps a full line instead of one letter per line (C-M6)', async () => {
    const draw = () =>
      render(
        <ThemeProvider theme={customerTheme}>
          <Row leading={<View testID="lead" />} subtitle="Room 12" title="Rahul Mehta" trailing={<RNText>Here</RNText>} />
        </ThemeProvider>,
      );
    await textSize(1);
    await draw();
    const flatRow = () => StyleSheet.flatten(screen.getByTestId('lead').parent?.props.style) as { flexDirection?: string };
    expect(flatRow().flexDirection).toBe('row');
    await textSize(2);
    await draw();
    expect(flatRow().flexDirection).toBe('column');
    expect(screen.getByText('Rahul Mehta')).toBeOnTheScreen();
  });

  it('caps initials where two wide capitals still fit their circle, so RM never reads as RN (C-M6)', async () => {
    await render(
      <ThemeProvider theme={customerTheme}>
        <Avatar name="Rahul Mehta" />
      </ThemeProvider>,
    );
    const initials = screen.getByText('RM', { includeHiddenElements: true });
    expect(initials.props.maxFontSizeMultiplier).toBe(1.4);
    expect(initials.props.numberOfLines).toBe(1);
  });
});

describe('display type on iOS (C-M1)', () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
  });

  it('needs headroom above a poster line set tighter than the font', () => {
    // 46 on 50: Halant's tallest marks need 0.97 + 0.486 em = 67pt, so 17pt stands above the box.
    expect(displayHeadroom(46, 50, 1)).toBe(17);
    expect(displayHeadroom(46, 50, 1.5)).toBe(26);
    // A body line (16 on 24) already has room.
    expect(displayHeadroom(16, 24, 1)).toBe(0);
  });

  it('gives a poster title its headroom on iOS without moving the line', async () => {
    Platform.OS = 'ios';
    await textSize(1);
    await render(
      <ThemeProvider theme={customerTheme}>
        <Text variant="poster">Bali</Text>
      </ThemeProvider>,
    );
    const style = StyleSheet.flatten(screen.getByText('Bali').props.style) as { marginTop?: number; paddingTop?: number };
    const { fontSize, lineHeight } = customerTheme.type.poster;
    const room = displayHeadroom(fontSize, lineHeight, 1);
    expect(room).toBeGreaterThan(0);
    expect(style.paddingTop).toBe(room);
    expect(style.marginTop).toBe(-room);
  });

  it('leaves Android display text and every sans role as they were', async () => {
    Platform.OS = 'android';
    await render(
      <ThemeProvider theme={customerTheme}>
        <Text variant="poster">Bali</Text>
        <Text variant="body">Day one</Text>
      </ThemeProvider>,
    );
    expect(StyleSheet.flatten(screen.getByText('Bali').props.style).paddingTop).toBeUndefined();
    expect(StyleSheet.flatten(screen.getByText('Day one').props.style).paddingTop).toBeUndefined();
  });
});

describe('buttons at large text (C-M7)', () => {
  it('rounds a button no more than a capsule of its resting height, so a wrapped label is not clipped by the corners', async () => {
    await render(
      <ThemeProvider theme={staffTheme}>
        <Button label="Accept invitation" onPress={jest.fn()} />
      </ThemeProvider>,
    );
    const button = screen.getByRole('button', { name: 'Accept invitation' });
    type Styled = { props: { style?: StyleProp<ViewStyle> } };
    const radii = [button as Styled, ...(button.children as unknown as Styled[])]
      .map((node) => StyleSheet.flatten(node.props.style)?.borderRadius)
      .filter((radius): radius is number => typeof radius === 'number');
    expect(radii.length).toBeGreaterThan(0);
    expect(Math.max(...radii)).toBeLessThanOrEqual(24);
  });
});
