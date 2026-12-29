import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Profiler } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { createGestureController, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { contrast } from './contrast-for-tests';
import { Button, faceStyle, PressableScale, StatusPill, Text, ThemeProvider } from './primitives';
import { type AppTheme, customerTheme, staffDarkTheme, staffTheme, themeForScript } from './tokens';
import { faces, typeSet } from './typefaces';

type Shared = { get: () => number };
const reanimated = jest.requireMock<{ useSharedValue: (initial: number) => Shared }>('react-native-reanimated');

/** Records every shared value the components under test create, in creation order. */
function watchSharedValues() {
  const made: Shared[] = [];
  const original = reanimated.useSharedValue;
  jest.spyOn(reanimated, 'useSharedValue').mockImplementation((initial: number) => {
    const value = original(initial);
    if (!made.includes(value)) made.push(value);
    return value;
  });
  return made;
}

/** PressableScale makes its press value first. */
function first(made: Shared[]): Shared {
  const value = made[0];
  if (!value) throw new Error('PressableScale made no shared value');
  return value;
}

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

  it('makes the light pill the main action on a navy panel, day and night, and a raised navy pill the other', async () => {
    for (const theme of [staffTheme, staffDarkTheme]) {
      const fillOf = (name: string) => StyleSheet.flatten((screen.getByRole('button', { name }).children[0] as unknown as { props: { style: object } }).props.style) as { backgroundColor?: string };
      await themed(
        <>
          <Button label="Take headcount" onPanel />
          <Button label="Announce" onPanel variant="secondary" />
        </>,
        theme,
      );
      expect(fillOf('Take headcount').backgroundColor).toBe('#ffffff');
      expect(styleOf('Take headcount').color).toBe(theme.color.navy);
      expect(fillOf('Announce').backgroundColor).toBe(theme.color.panelRaised);
      expect(styleOf('Announce').color).toBe(theme.color.onNavy);
    }
  });

  it('says a disabled button is off by its colours, day and night, and keeps its words at 4.5:1', async () => {
    const variants = ['primary', 'secondary', 'danger'] as const;
    for (const theme of [staffTheme, staffDarkTheme]) {
      for (const onPanel of [false, true]) {
        const ground = onPanel ? theme.color.panel : theme.color.paper;
        const look = async (variant: (typeof variants)[number], state: object) => {
          await themed(<Button label="Send again in 26 s" onPanel={onPanel} variant={variant} {...state} />, theme);
          const box = screen.getByRole('button').children[0] as unknown as { props: { style: object } };
          const { backgroundColor, opacity } = StyleSheet.flatten(box.props.style) as { backgroundColor: string; opacity: number };
          return { backgroundColor, color: String(styleOf('Send again in 26 s').color), opacity };
        };
        for (const variant of variants) {
          const on = await look(variant, {});
          const off = await look(variant, { disabled: true });
          expect(off.opacity).toBe(1);
          expect([off.backgroundColor, off.color]).not.toEqual([on.backgroundColor, on.color]);
          expect(off.color).not.toBe(on.color);
          expect(off.backgroundColor).toBe('transparent');
          for (const under of onPanel ? [ground] : [ground, theme.color.raised, theme.color.warningSoft]) expect(contrast(off.color, under)).toBeGreaterThanOrEqual(4.5);
          // Busy is not off: it keeps its colours, and its spinner says why it waits.
          expect(await look(variant, { busy: true, disabled: true })).toEqual(on);
        }
      }
    }
  });

  it('never lets a disabled button stand out more than an enabled one, on any ground, day and night', async () => {
    const louder: string[] = [];
    for (const theme of [staffTheme, staffDarkTheme]) {
      const { color } = theme;
      const grounds = { page: [color.paper, color.raised, color.warningSoft, color.fill], panel: [color.panel, color.navy] };
      for (const onPanel of [false, true]) {
        for (const variant of ['primary', 'secondary', 'danger'] as const) {
          const look = async (disabled: boolean) => {
            await themed(<Button disabled={disabled} label="Send" onPanel={onPanel} variant={variant} />, theme);
            const box = screen.getByRole('button').children[0] as unknown as { props: { style: object } };
            return StyleSheet.flatten(box.props.style) as { backgroundColor: string; borderColor: string };
          };
          const on = await look(false);
          const off = await look(true);
          for (const ground of onPanel ? grounds.panel : grounds.page) {
            const stands = ({ backgroundColor }: { backgroundColor: string }) => (backgroundColor === 'transparent' ? 1 : contrast(backgroundColor, ground));
            if (stands(off) > stands(on)) louder.push(`${theme.scheme} ${variant}${onPanel ? ' on navy' : ''} on ${ground}`);
          }
        }
      }
    }
    expect(louder).toEqual([]);
  });

  it('sets the words of a disabled button in the regular weight on the same line, and keeps a busy one semibold', async () => {
    for (const theme of [staffTheme, staffDarkTheme, customerTheme, themeForScript(customerTheme, 'indic')]) {
      for (const onPanel of [false, true]) {
        for (const variant of ['primary', 'secondary', 'danger'] as const) {
          const draw = async (state: object) => {
            await themed(<Button label="Send" onPanel={onPanel} variant={variant} {...state} />, theme);
            const box = screen.getByRole('button').children[0] as unknown as { props: { style: object } };
            const { borderWidth, minHeight, paddingHorizontal, paddingVertical } = StyleSheet.flatten(box.props.style) as Record<string, unknown>;
            const { fontFamily, fontSize, lineHeight } = styleOf('Send');
            return { fontFamily, size: { borderWidth, fontSize, lineHeight, minHeight, paddingHorizontal, paddingVertical } };
          };
          const on = await draw({});
          const off = await draw({ disabled: true });
          expect(on.fontFamily).toBe(theme.font.semibold.postScriptName);
          expect(off.fontFamily).toBe(theme.font.regular.postScriptName);
          // Nothing that makes the button's height changes.
          expect(off.size).toEqual(on.size);
          expect((await draw({ busy: true, disabled: true })).fontFamily).toBe(on.fontFamily);
        }
      }
    }
  });

  it('leaves what a disabled pressable holds at full strength, so its words are never faded', async () => {
    await themed(
      <PressableScale accessibilityLabel="Phone" accessibilityRole="radio" disabled>
        <Text tone="quiet" variant="label">
          Coming soon
        </Text>
      </PressableScale>,
    );
    const box = screen.getByRole('radio').children[0] as unknown as { props: { style: object } };
    expect(StyleSheet.flatten(box.props.style)).toMatchObject({ opacity: 1 });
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

  it("sets the typographer's apostrophe in the serif display type, and leaves body text and quotes alone", async () => {
    await render(
      <ThemeProvider theme={customerTheme}>
        <Text variant="title">This trip isn't available</Text>
        <Text>Don't panic</Text>
        <Text variant="section">'Quoted'</Text>
      </ThemeProvider>
    );
    expect(screen.getByText('This trip isn\u2019t available')).toBeOnTheScreen();
    expect(screen.getByText("Don't panic")).toBeOnTheScreen();
    expect(screen.getByText("'Quoted'")).toBeOnTheScreen();
  });

  it('has the title face draw the joined letters it has no shape for, in what a person typed too', async () => {
    await themed(
      <>
        <Text variant="title">यह यात्रा उपलब्ध नहीं है</Text>
        <Text variant="title">{'गान्धी'}, दुग्ध</Text>
        <Text variant="body">उपलब्ध</Text>
      </>,
    );
    expect(screen.getByText('यह यात्रा उपलब्\u200dध नहीं है')).toBeOnTheScreen();
    expect(screen.getByText('गान्\u200dधी, दुग्\u200dध')).toBeOnTheScreen();
    expect(screen.getByText('उपलब्ध')).toBeOnTheScreen();
  });

  it('caps only the large figure for Dynamic Type', async () => {
    await themed(
      <>
        <Text variant="figure">12 of 14 here</Text>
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
    expect(styleOf('Bali').fontFamily).toBe(typeSet.latin.display.postScriptName);
    expect(styleOf('Body').fontFamily).toBe(typeSet.latin.regular.postScriptName);
  });

  it('keeps figures in their own face with tabular numbers when the script is Indic', async () => {
    await themed(
      <>
        <Text tabular variant="bodyStrong">
          3/5
        </Text>
        <Text variant="bodyStrong">दस्तावेज़</Text>
      </>,
      themeForScript(customerTheme, 'indic')
    );
    expect(styleOf('3/5')).toMatchObject({ fontFamily: typeSet.figures.semibold.postScriptName, fontVariant: ['tabular-nums'] });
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

  describe('press feedback on the UI thread', () => {
    afterEach(() => jest.restoreAllMocks());

    /** A parent screen with a render counter (a Profiler commit counts any render under it). */
    const renderCounted = async (onPress: () => void) => {
      const commits = { count: 0 };
      await themed(
        <Profiler id="parent" onRender={() => (commits.count += 1)}>
          <PressableScale accessibilityLabel="Open trip" accessibilityRole="button" onPress={onPress} testID="trip">
            <Text>Open trip</Text>
          </PressableScale>
        </Profiler>
      );
      return commits;
    };

    it('sets the press value when the finger lands, with no React render', async () => {
      const made = watchSharedValues();
      const onPress = jest.fn();
      const commits = await renderCounted(onPress);
      const pressed = first(made);
      const before = commits.count;
      expect(pressed.get()).toBe(0);

      await act(async () => createGestureController('trip-press').begin());

      expect(pressed.get()).toBe(1);
      expect(commits.count).toBe(before);
      // The look is not the press: only the Pressable's own release calls onPress.
      expect(onPress).not.toHaveBeenCalled();
    });

    it('lets the look go when the finger lifts, still with no React render', async () => {
      const made = watchSharedValues();
      const commits = await renderCounted(jest.fn());
      const pressed = first(made);
      const before = commits.count;

      const finger = createGestureController('trip-press');
      await act(async () => finger.begin());
      expect(pressed.get()).toBe(1);
      await act(async () => finger.end());

      expect(pressed.get()).toBe(0);
      expect(commits.count).toBe(before);
    });

    it('lets the look go and presses nothing when the finger moves off to scroll', async () => {
      const made = watchSharedValues();
      const onPress = jest.fn();
      await renderCounted(onPress);
      const pressed = first(made);

      // Past one touch slop the gesture fails, as it does when a list starts to scroll.
      const finger = createGestureController('trip-press');
      await act(async () => finger.begin());
      await act(async () => finger.fail());

      expect(pressed.get()).toBe(0);
      expect(onPress).not.toHaveBeenCalled();
    });

    it('keeps onPress, the role and the label on the pressable', async () => {
      const onPress = jest.fn();
      await renderCounted(onPress);
      const trip = screen.getByRole('button', { name: 'Open trip' });
      expect(trip.props.testID).toBe('trip');
      await fireEvent.press(trip);
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    // React Native's Yoga keeps the legacy StretchFlexBasis errata: a growing child of a
    // content-sized column in a scroll view takes the scroll's remaining height. An unsized press
    // area that could grow stretched the trip's Up next card (its "See the day" pill) by screens.
    it('keeps an unsized press area the size of what it holds, so it never stretches its card', async () => {
      await renderCounted(jest.fn());
      const area = StyleSheet.flatten(screen.getByRole('button', { name: 'Open trip' }).props.style) ?? {};
      expect(area.flexGrow ?? 0).toBe(0);
      expect(area.flex ?? 0).toBe(0);
    });

    it('fills its cell when the caller sizes it (a tile in a row)', async () => {
      await themed(
        <PressableScale accessibilityLabel="Call" accessibilityRole="button" onPress={jest.fn()} outerStyle={{ flex: 1 }}>
          <Text>Call</Text>
        </PressableScale>
      );
      expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Call' }).props.style)).toEqual({ flexGrow: 1 });
    });

    it('takes no touches while disabled', async () => {
      const onPress = jest.fn();
      await themed(<Button disabled label="Send" onPress={onPress} testID="send" />);
      expect(getByGestureTestId('send-press').config.enabled).toBe(false);
      await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
      expect(onPress).not.toHaveBeenCalled();
    });
  });
});
