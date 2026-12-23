import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Dimensions, Platform, type StyleProp, StyleSheet, Text as RNText, type TextStyle, View, type ViewStyle } from 'react-native';

import { Icon, iconSize } from './icon';
import { Button, StatusPill, Text, ThemeProvider } from './primitives';
import { Segmented, Tag } from './controls';
import { SectionTitle } from './layout';
import { Avatar, avatarSize, INITIALS_MAX_SCALE, Row } from './rows';
import { isLargeText, textScale, wholeWordScale, wholeWordShrink } from './text-size';
import { customerTheme, staffTheme, themeForScript } from './tokens';
import { baselineDrop, displayRoom, heightsOf } from './type-metrics';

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

describe('a section’s action', () => {
  it('is body text on one line, 15/19', async () => {
    await render(
      <ThemeProvider theme={staffTheme}>
        <SectionTitle action={{ label: 'See all', onPress: jest.fn() }}>Updates</SectionTitle>
      </ThemeProvider>,
    );
    expect(StyleSheet.flatten(screen.getByText('See all').props.style)).toMatchObject({ fontSize: 15, lineHeight: 19 });
  });
});

describe('the touch area of a section’s action', () => {
  it.each([
    ['Connect', staffTheme, 44],
    ['Citius', customerTheme, 48],
    ['Citius in Hindi', themeForScript(customerTheme, 'indic'), 48],
  ] as const)('is a full target tall in %s, by reach alone: the words keep their place', async (_app, theme, target) => {
    await render(
      <ThemeProvider theme={theme}>
        <SectionTitle action={{ label: 'See all', onPress: jest.fn() }}>Updates</SectionTitle>
      </ThemeProvider>,
    );
    const button = screen.getByRole('button', { name: 'See all' });
    const { bottom, top } = button.props.hitSlop as { bottom: number; top: number };
    const words = StyleSheet.flatten(screen.getByText('See all').props.style) as { lineHeight: number };
    expect(top + words.lineHeight + bottom).toBeGreaterThanOrEqual(target);
    for (const node of [button, screen.getByText('See all')]) {
      const { margin, minHeight, padding, paddingVertical } = StyleSheet.flatten(node.props.style) ?? {};
      expect([margin, minHeight, padding, paddingVertical]).toEqual([undefined, undefined, undefined, undefined]);
    }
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
    expect(pill()?.borderRadius).toBe(staffTheme.radius.pill);
    await textSize(3.571);
    expect(pill()?.borderRadius).toBe(staffTheme.radius.inner);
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

  it("gives a title room on every side on iOS, in the line's own room", async () => {
    Platform.OS = 'ios';
    await textSize(1);
    await render(
      <ThemeProvider theme={customerTheme}>
        <Text style={{ marginHorizontal: 2, marginTop: 6, paddingBottom: 4 }} variant="display">
          Bali
        </Text>
      </ThemeProvider>,
    );
    const { fontSize, lineHeight } = customerTheme.type.display;
    const room = displayRoom(fontSize, lineHeight, 1);
    expect(room.top).toBeGreaterThan(0);
    expect(room.bottom).toBeGreaterThan(0);
    expect(room.right).toBeGreaterThan(0);
    expect(StyleSheet.flatten(screen.getByText('Bali').props.style)).toMatchObject({
      marginBottom: -room.bottom - room.top - room.down,
      marginLeft: 2 - room.left,
      marginRight: 2 - room.right,
      marginTop: 6 + room.down,
      paddingBottom: 4 + room.bottom,
      paddingLeft: room.left,
      paddingRight: room.right,
      paddingTop: room.top,
      transform: [{ translateY: -room.top }],
    });
  });

  // React Native 0.88 on iOS: a line shorter than the font's box has its baseline the descent above
  // its foot, and `ParagraphShadowNode::baseline` counts from the text's first line, not its padding.
  it.each(['hero', 'display', 'dayTitle', 'section', 'title'] as const)('sets a %s in the middle of its line on iOS, as Android does, with its neighbours on its baseline', async (variant) => {
    Platform.OS = 'ios';
    await textSize(1);
    await render(
      <ThemeProvider theme={customerTheme}>
        <Text variant={variant}>Bali</Text>
      </ThemeProvider>,
    );
    const { fontSize, lineHeight } = customerTheme.type[variant];
    const { marginBottom, marginTop, paddingBottom, paddingTop, transform } = StyleSheet.flatten(screen.getByText('Bali').props.style) as Record<'marginBottom' | 'marginTop' | 'paddingBottom' | 'paddingTop', number> & {
      transform: { translateY: number }[];
    };
    const reported = lineHeight - heightsOf('display').descent * fontSize;
    const drawn = marginTop + transform[0]!.translateY + paddingTop + reported;
    expect(lineHeight - drawn).toBeCloseTo(baselineDrop('display', fontSize, lineHeight, 'android'), 5);
    // What a row lays its other words level with, and the room the title takes.
    expect(marginTop + reported).toBeCloseTo(drawn, 5);
    expect(marginTop + paddingTop + lineHeight + paddingBottom + marginBottom).toBeCloseTo(lineHeight, 5);
  });

  /** A title that shrinks to fit, and what holds it on iOS. */
  async function fitted(variant: 'display' | 'hero' | 'section', fontScale: number, style?: TextStyle) {
    await textSize(fontScale);
    const view = await render(
      <ThemeProvider theme={customerTheme}>
        <Text adjustsFontSizeToFit numberOfLines={1} style={style} variant={variant}>
          Thiruvananthapuram
        </Text>
      </ThemeProvider>,
    );
    const title = screen.getByText('Thiruvananthapuram');
    return { holder: StyleSheet.flatten(title.parent!.props.style) as ViewStyle, title: StyleSheet.flatten(title.props.style) as TextStyle & Record<string, number>, view };
  }

  // iOS shrinks the letters but keeps a line height it was told, and sets them from that line's foot
  // up. Told none, the text is as tall as the letters it draws, whatever their size.
  it.each([
    ['section', 1],
    ['section', 3.1],
    ['display', 1],
    ['hero', 3.1],
  ] as const)('keeps a %s that shrank in the middle of its line on iOS, at text size %s', async (variant, fontScale) => {
    Platform.OS = 'ios';
    const { holder, title, view } = await fitted(variant, fontScale);
    const { fontSize, lineHeight, maxFontSizeMultiplier = 1 } = customerTheme.type[variant];
    const line = lineHeight * Math.min(fontScale, maxFontSizeMultiplier);
    const full = fontSize * Math.min(fontScale, maxFontSizeMultiplier);
    const { ascent, descent } = heightsOf('display');
    expect(title.lineHeight).toBeUndefined();
    expect(holder).toMatchObject({ justifyContent: 'center', minHeight: line });
    const { marginBottom, marginTop, paddingBottom, paddingTop } = title as Record<string, number>;
    for (const shrink of [1, 0.85, 0.7, 0.5]) {
      const drawn = full * shrink;
      const taken = marginTop! + paddingTop! + (ascent + descent) * drawn + paddingBottom! + marginBottom!;
      // It never stretches its holder, which so keeps the line's height.
      expect(taken).toBeLessThanOrEqual(line);
      // The padding is taken back by the transform, so the letters start at the text's own top.
      expect(title.transform).toEqual([{ translateY: -paddingTop! }]);
      const baseline = (line - taken) / 2 + marginTop! + ascent * drawn;
      expect(line - baseline).toBeCloseTo(baselineDrop('display', drawn, line, 'android'), 5);
    }
    await view.unmount();
  });

  it('places a shrinking title by its holder on iOS, and leaves it one text on Android', async () => {
    const style = { alignSelf: 'center', color: 'red', flex: 1, marginTop: 3, textAlign: 'center', transform: [{ rotate: '2deg' }] } as const;
    Platform.OS = 'ios';
    const ios = await fitted('section', 1, style);
    expect(ios.holder).toMatchObject({ alignSelf: 'center', flex: 1, marginTop: 3, transform: [{ rotate: '2deg' }] });
    expect(ios.title).toMatchObject({ color: 'red', textAlign: 'center' });
    expect(ios.title.flex).toBeUndefined();
    await ios.view.unmount();
    Platform.OS = 'android';
    const android = await fitted('section', 1, style);
    expect(android.title).toMatchObject({ ...style, lineHeight: customerTheme.type.section.lineHeight });
  });

  it('keeps a transform of its own on a title on iOS, on top of its place in the line', async () => {
    Platform.OS = 'ios';
    await textSize(1);
    await render(
      <ThemeProvider theme={customerTheme}>
        <Text style={{ transform: [{ scale: 0.9 }, { rotate: '2deg' }] }} variant="display">
          Bali
        </Text>
      </ThemeProvider>,
    );
    const { fontSize, lineHeight } = customerTheme.type.display;
    expect(StyleSheet.flatten(screen.getByText('Bali').props.style).transform).toEqual([{ translateY: -displayRoom(fontSize, lineHeight, 1).top }, { scale: 0.9 }, { rotate: '2deg' }]);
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

  describe('with the label kept to whole words', () => {
    /** "headcount" in Allo SemiBold, in ems: the sum of its letters' widths in the font file. */
    const HEADCOUNT = 5.104;
    /** Connect's Today card: the screen's margin and the card's padding. */
    const INSET = 40;
    const LARGEST_IOS = 3.571;
    const cap = () => Number(screen.getByText('Take headcount').props.maxFontSizeMultiplier);
    const draw = (extra: object = {}) =>
      render(
        <ThemeProvider theme={staffTheme}>
          <Button label="Take headcount" labelInset={INSET} {...extra} />
        </ThemeProvider>,
      );

    it.each([320, 360, 375, 390, 402, 440])('keeps "headcount" on one line at the largest iPhone text, %i points wide', async (width) => {
      await textSize(LARGEST_IOS, width);
      await draw();
      const drawn = HEADCOUNT * staffTheme.type.bodyStrong.fontSize * Math.min(cap(), LARGEST_IOS);
      expect(drawn).toBeLessThanOrEqual(width - INSET * 2 - 18);
      // It still grows well past the default size.
      expect(cap()).toBeGreaterThan(2);
    });

    it('leaves the text at its own size, however small the phone', async () => {
      await textSize(1, 120);
      await draw();
      expect(cap()).toBe(1);
    });

    it('leaves room for an icon, and puts no limit on a label that asks for none', async () => {
      await textSize(LARGEST_IOS, 320);
      await draw();
      const plain = cap();
      await draw({ icon: <View /> });
      expect(cap()).toBeLessThan(plain);
      await draw({ labelInset: undefined });
      expect(screen.getByText('Take headcount').props.maxFontSizeMultiplier).toBeUndefined();
    });

    it('counts a wide word at its real width: six letters of "common" need more than six of "little"', () => {
      // "common" is 4.21 ems in Inter SemiBold, the widest for its length of the apps' own words.
      expect(wholeWordScale('common', 200, 15) * 4.21 * 15).toBeLessThanOrEqual(200);
      expect(wholeWordScale('little', 200, 15)).toBeGreaterThan(wholeWordScale('common', 200, 15));
    });
  });

  describe('a name with a long word', () => {
    /** "Raghunathan" in Allo SemiBold, in ems. */
    const RAGHUNATHAN = 6.32;
    const lay = (name: string, lines: { text: string; width: number }[]) => fireEvent(screen.getByText(name), 'textLayout', { nativeEvent: { lines } });
    const cap = (name: string) => screen.getByText(name).props.maxFontSizeMultiplier as number | undefined;
    const row = (title: string) => (
      <ThemeProvider theme={staffTheme}>
        <Row title={title} />
      </ThemeProvider>
    );

    it('knows a broken word from a line that ends at a space, a hyphen, a dash or a slash', () => {
      const shrink = (...texts: string[]) => wholeWordShrink(texts.map((text) => ({ text, width: text.length * 10 })));
      expect(shrink('Meenakshi ', 'Raghunath', 'an')).toBeCloseTo((90 / 110) * 0.99);
      // Its last piece shares a line with the next word, and only its own letters count.
      expect(shrink('Raghunath', 'an Rao')).toBeCloseTo((90 / 110) * 0.99);
      // Broken twice, and the worst of two broken words.
      expect(shrink('Balasubra', 'maniamven', 'kat ', 'Raghunath', 'an')).toBeCloseTo((90 / 220) * 0.99);
      for (const whole of [['Meenakshi ', 'Raghunathan'], ['Anne-', 'Marie'], ['Srinagar\u2013', 'Gulmarg'], ['Srinagar\u2014', 'Gulmarg'], ['announce\u00AD', 'ments'], ['Raghunathan']]) expect(shrink(...whole)).toBe(1);
    });

    it('steps down until the word fits its line, and no further than it must', async () => {
      const name = 'Meenakshi Raghunathan';
      const size = staffTheme.type.rowTitle.fontSize;
      await textSize(3.1);
      await render(row(name));
      expect(cap(name)).toBeUndefined();
      await lay(name, [{ text: 'Meenakshi ', width: 272 }, { text: 'Raghunath', width: 5.13 * size * 3.1 }, { text: 'an', width: 1.19 * size * 3.1 }]);
      const drawn = RAGHUNATHAN * size * cap(name)!;
      expect(drawn).toBeLessThanOrEqual(5.13 * size * 3.1);
      expect(drawn).toBeGreaterThan(5.13 * size * 3.1 * 0.97);
    });

    it('ignores lines of the last name that arrive after the new one is drawn', async () => {
      await textSize(3.1);
      const view = await render(row('Meenakshi Raghunathan'));
      await view.rerender(row('Asha Rao'));
      await lay('Asha Rao', [{ text: 'Meenakshi ', width: 280 }, { text: 'Raghunath', width: 296 }, { text: 'an', width: 60 }]);
      expect(cap('Asha Rao')).toBeUndefined();
      await lay('Asha Rao', [{ text: 'Ash', width: 100 }, { text: 'a Rao', width: 160 }]);
      expect(cap('Asha Rao')).toBeLessThan(3.1);
    });

    describe('seen before', () => {
      const wide = (name: string, width: number) => fireEvent(screen.getByText(name), 'layout', { nativeEvent: { layout: { height: 60, width, x: 0, y: 0 } } });
      const broken = (name: string) => lay(name, [{ text: name.slice(0, 9), width: 290 }, { text: name.slice(9), width: 90 }]);

      it('is drawn whole at once in a row used again, and in a list opened again', async () => {
        await textSize(3.1);
        const view = await render(row('Venkataraman'));
        await wide('Venkataraman', 300);
        await broken('Venkataraman');
        const fitted = cap('Venkataraman')!;
        expect(fitted).toBeLessThan(3.1);
        await view.rerender(row('Asha Rao'));
        expect(cap('Asha Rao')).toBeUndefined();
        await view.rerender(row('Venkataraman'));
        expect(cap('Venkataraman')).toBe(fitted);
        await view.unmount();
        await render(row('Venkataraman'));
        expect(cap('Venkataraman')).toBe(fitted);
      });

      it('is fitted afresh at another width or another text size', async () => {
        await textSize(3.1);
        const view = await render(row('Krishnamurthy'));
        await wide('Krishnamurthy', 300);
        await broken('Krishnamurthy');
        await view.unmount();
        await render(row('Krishnamurthy'));
        await wide('Krishnamurthy', 380);
        expect(cap('Krishnamurthy')).toBeUndefined();
        await textSize(2);
        expect(cap('Krishnamurthy')).toBeUndefined();
      });

      it('keeps only the last 200 names', async () => {
        await textSize(3.1);
        const names = Array.from({ length: 201 }, (_, index) => `Subramaniam${String(index).padStart(3, '0')}`);
        const view = await render(row(names[0]!));
        await wide(names[0]!, 300);
        for (const name of names) {
          await view.rerender(row(name));
          await broken(name);
        }
        await view.rerender(row('Asha Rao'));
        await view.rerender(row(names[0]!));
        expect(cap(names[0]!)).toBeUndefined();
        await view.rerender(row(names[200]!));
        expect(cap(names[200]!)).toBeLessThan(3.1);
      });
    });

    it('leaves a name that fits alone, starts afresh for another name, and adds nothing at the normal size', async () => {
      await textSize(3.1);
      const view = await render(row('Meenakshi Raghunathan'));
      await lay('Meenakshi Raghunathan', [{ text: 'Meenakshi ', width: 280 }, { text: 'Raghunath', width: 296 }, { text: 'an', width: 60 }]);
      await view.rerender(row('Asha Rao'));
      await lay('Asha Rao', [{ text: 'Asha ', width: 120 }, { text: 'Rao', width: 90 }]);
      expect(cap('Asha Rao')).toBeUndefined();
      await textSize(1);
      await view.rerender(row('Asha Rao'));
      expect(screen.getByText('Asha Rao').props.onTextLayout).toBeUndefined();
    });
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
