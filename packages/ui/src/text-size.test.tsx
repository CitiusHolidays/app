import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, render, screen } from '@testing-library/react-native';
import { Dimensions, Platform, type StyleProp, StyleSheet, Text as RNText, View, type ViewStyle } from 'react-native';

import { Icon, iconSize } from './icon';
import { Button, StatusPill, Text, ThemeProvider } from './primitives';
import { Segmented, Tag } from './controls';
import { SectionTitle } from './layout';
import { Avatar, avatarSize, INITIALS_MAX_SCALE, Row } from './rows';
import { isLargeText, textScale } from './text-size';
import { customerTheme, staffTheme } from './tokens';
import { displayRoom } from './type-metrics';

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

  it('wraps a row title and subtitle whole at large text, rather than cutting them at the default line count', async () => {
    const title = 'Citius Holidays, Bengaluru';
    const draw = () =>
      render(
        <ThemeProvider theme={customerTheme}>
          <Row subtitle="+91 99008 14292" subtitleLines={1} title={title} />
        </ThemeProvider>,
      );
    await textSize(1);
    await draw();
    expect(screen.getByText(title).props.numberOfLines).toBe(2);
    expect(screen.getByText('+91 99008 14292').props.numberOfLines).toBe(1);
    await textSize(3.1);
    await draw();
    expect(screen.getByText(title).props.numberOfLines).toBeUndefined();
    expect(screen.getByText('+91 99008 14292').props.numberOfLines).toBeUndefined();
  });

  it('caps the initials and grows their circle by the same factor, so two capitals never clip (C-M6)', async () => {
    const circle = () => StyleSheet.flatten(screen.getByText('RM', { includeHiddenElements: true }).parent?.props.style) as { height: number; width: number };
    const draw = () =>
      render(
        <ThemeProvider theme={customerTheme}>
          <Avatar name="Rahul Mehta" />
        </ThemeProvider>,
      );
    await textSize(1);
    await draw();
    const initials = screen.getByText('RM', { includeHiddenElements: true });
    expect(initials.props.maxFontSizeMultiplier).toBe(INITIALS_MAX_SCALE);
    expect(initials.props.numberOfLines).toBe(1);
    expect(circle()).toMatchObject({ height: 40, width: 40 });
    // AX5: the initials stop at 1.4x, and the circle grows 1.4x with them ("RM" read as "RN").
    await textSize(3.1);
    await draw();
    expect(circle()).toMatchObject({ height: 56, width: 56 });
    expect(avatarSize(40, 1.2)).toBe(48);
    expect(avatarSize(40, 0.85)).toBe(40);
  });
});

describe('section headings at large text', () => {
  it('caps a section heading where "Announcements" still fits the screen', async () => {
    await textSize(3.1);
    await render(
      <ThemeProvider theme={staffTheme}>
        <SectionTitle>Announcements</SectionTitle>
      </ThemeProvider>,
    );
    expect(screen.getByText('Announcements').props.maxFontSizeMultiplier).toBe(1.85);
  });
});

describe('tags at large text', () => {
  it('wraps a long tag inside its row rather than cutting the name ("You: Asha Te…")', async () => {
    await textSize(3.1);
    await render(
      <ThemeProvider theme={customerTheme}>
        <Tag label="You: Asha Testguest" />
      </ThemeProvider>,
    );
    const label = screen.getByText('You: Asha Testguest');
    expect(label.props.numberOfLines).toBeUndefined();
    let node = label.parent;
    while (node && StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>)?.borderWidth !== 1) node = node.parent;
    const pill = StyleSheet.flatten(node?.props.style as StyleProp<ViewStyle>);
    expect(pill?.maxWidth).toBe('100%');
    expect(pill?.flexShrink).not.toBe(0);
  });

  it('brings its corners in at large text, so the curve never cuts a wrapped line ("Tour / Manager")', async () => {
    const pill = () => {
      let node = screen.getByText('Tour Manager').parent;
      while (node && StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>)?.borderWidth !== 1) node = node.parent;
      return StyleSheet.flatten(node?.props.style as StyleProp<ViewStyle>);
    };
    await textSize(1);
    await render(
      <ThemeProvider theme={staffTheme}>
        <Tag label="Tour Manager" tone="dark" />
      </ThemeProvider>,
    );
    expect(pill()?.borderRadius).toBe(staffTheme.radius.chip);
    await textSize(3.571);
    expect(pill()?.borderRadius).toBe(staffTheme.radius.inset);
  });
});

describe('status pills at large text', () => {
  it('wraps a long state inside the pill, never "! Consent wit…" (C-M6)', async () => {
    await textSize(3.1);
    await render(
      <ThemeProvider theme={customerTheme}>
        <StatusPill kind="attention" label="Consent withdrawn" />
      </ThemeProvider>,
    );
    const label = screen.getByText('Consent withdrawn');
    expect(label.props.numberOfLines).toBeUndefined();
    expect(StyleSheet.flatten(label.parent?.props.style)?.maxWidth ?? StyleSheet.flatten(label.parent?.parent?.props.style)?.maxWidth).toBe('100%');
  });
});

describe('segmented control at large text', () => {
  const OPTIONS = [
    { label: 'Schedule', value: 'schedule' },
    { label: 'Contacts', value: 'contacts' },
    { label: 'Documents', value: 'documents' },
  ];
  const layout = (width: number, height = 40, y = 0) => ({ nativeEvent: { layout: { height, width, x: 0, y } } });

  async function drawWith(labelWidth: number) {
    await render(
      <ThemeProvider theme={staffTheme}>
        <Segmented label="Section" onChange={() => undefined} options={OPTIONS} value="contacts" />
      </ThemeProvider>,
    );
    const track = screen.getByLabelText('Section');
    await act(async () => track.props.onLayout(layout(350, 48)));
    // The unseen measure: the widest label at this text size.
    const measure = screen.getAllByText('Documents', { includeHiddenElements: true })[0]!.parent!;
    await act(async () => measure.props.onLayout(layout(labelWidth)));
    for (const [index, tab] of screen.getAllByRole('tab').entries()) {
      let line = tab.parent;
      while (line && !line.props.onLayout) line = line.parent;
      await act(async () => line!.props.onLayout(layout(342, 44, 4 + index * 44)));
    }
    return track;
  }

  it('keeps its options side by side while the widest label fits a segment', async () => {
    const track = await drawWith(80);
    expect(StyleSheet.flatten(track.props.style).flexDirection).toBe('row');
  });

  it('stacks its options, one to a line, once a label would break mid-word ("Schedu/le")', async () => {
    // A segment is (350 - 8) / 3 = 114 wide; at Android 2.0 "Documents" needs 150.
    const track = await drawWith(150);
    expect(StyleSheet.flatten(track.props.style).flexDirection).toBe('column');
    expect(screen.getAllByRole('tab')).toHaveLength(3);
  });
});

describe('display type (C-M1)', () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
  });

  it('gives a poster title room on every side on iOS without moving the line', async () => {
    Platform.OS = 'ios';
    await textSize(1);
    await render(
      <ThemeProvider theme={customerTheme}>
        <Text style={{ marginHorizontal: 2, marginTop: 6, paddingBottom: 4 }} variant="poster">
          Bali
        </Text>
      </ThemeProvider>,
    );
    const { fontSize, lineHeight } = customerTheme.type.poster;
    const room = displayRoom(fontSize, lineHeight, 1);
    expect(room.top).toBeGreaterThan(0);
    expect(room.bottom).toBeGreaterThan(0);
    expect(room.right).toBeGreaterThan(0);
    expect(StyleSheet.flatten(screen.getByText('Bali').props.style)).toMatchObject({
      marginBottom: -room.bottom,
      marginLeft: 2 - room.left,
      marginRight: 2 - room.right,
      marginTop: 6 - room.top,
      paddingBottom: 4 + room.bottom,
      paddingLeft: room.left,
      paddingRight: room.right,
      paddingTop: room.top,
    });
  });

  it('draws an Android title past its box, unclipped, and leaves its box as it was', async () => {
    // React Native's default for a text is "hidden", which cut the ring of "Ålesund" and the last mark of "यात्राएँ".
    Platform.OS = 'android';
    await render(
      <ThemeProvider theme={customerTheme}>
        <Text variant="hero">Ålesund</Text>
        <Text variant="body">Day one</Text>
      </ThemeProvider>,
    );
    const title = StyleSheet.flatten(screen.getByText('Ålesund').props.style);
    expect(title.overflow).toBe('visible');
    expect(title.paddingTop).toBeUndefined();
    expect(title.marginRight).toBeUndefined();
    expect(StyleSheet.flatten(screen.getByText('Day one').props.style).overflow).not.toBe('visible');
  });

  it.each(['ios', 'android'] as const)('leaves every sans role as it was on %s', async (phone) => {
    Platform.OS = phone;
    await render(
      <ThemeProvider theme={customerTheme}>
        <Text variant="body">Day one</Text>
      </ThemeProvider>,
    );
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

  it('gives a long word the side padding at large text, so "Take headcount" never breaks as "headcoun / t"', async () => {
    type Styled = { props: { style?: StyleProp<ViewStyle> } };
    const padding = () => {
      const button = screen.getByRole('button', { name: 'Take headcount' });
      return [button as Styled, ...(button.children as unknown as Styled[])]
        .map((node) => StyleSheet.flatten(node.props.style)?.paddingHorizontal)
        .find((value) => typeof value === 'number');
    };
    await textSize(1);
    await render(
      <ThemeProvider theme={staffTheme}>
        <Button label="Take headcount" onPress={jest.fn()} />
      </ThemeProvider>,
    );
    expect(padding()).toBe(20);
    await textSize(3.571);
    expect(padding()).toBe(8);
  });
});
