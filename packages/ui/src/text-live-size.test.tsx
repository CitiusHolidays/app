import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet, TextInput } from 'react-native';

import { Segmented } from './controls';
import { PageTitle } from './layout';
import { Text, ThemeProvider } from './primitives';
import { Row } from './rows';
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

describe('a very large text size put back while a screen is open', () => {
  it('draws the words of a row in a box of their own, never in the one the stacked row had', async () => {
    // Yoga keeps the flex basis of a box React uses again: the stacked words' height became the
    // least width of the words beside a Call button, and pushed it off the screen. A test renderer
    // has no layout, so this holds the cause: the two boxes are not the same one.
    await render(
      <ThemeProvider theme={staffTheme}>
        <Row leading={<Text testID="lead">1</Text>} subtitle="+91 22 0000 0000" title="Mumbai office" trailing={<TextInput testID="trail" />} />
      </ThemeProvider>,
    );
    const words = () => screen.getByLabelText('Mumbai office, +91 22 0000 0000');
    const trailing = screen.getByTestId('trail');
    await setWindow({ fontScale: 3.571 });
    const stacked = words().parent;
    expect(StyleSheet.flatten(stacked?.props.style)).toMatchObject({ alignSelf: 'stretch', flexDirection: 'row' });
    await setWindow({ fontScale: 1 });
    expect(StyleSheet.flatten(words().props.style)).toMatchObject({ flex: 1 });
    expect(words()).not.toBe(stacked);
    // What stands beside the words is the same view throughout, with whatever it holds.
    expect(screen.getByTestId('trail')).toBe(trailing);
  });

  it('gives the thumb of a segmented control no height once its options are side by side again', async () => {
    const options = [
      { label: 'Schedule', value: 'schedule' },
      { label: 'Roster', value: 'roster' },
    ];
    await render(
      <ThemeProvider theme={staffTheme}>
        <Segmented label="Section" onChange={jest.fn()} options={options} value="roster" />
      </ThemeProvider>,
    );
    const layout = (height: number, width: number, y = 0) => ({ nativeEvent: { layout: { height, width, x: 0, y } } });
    const track = screen.getByLabelText('Section');
    const [ruler] = track.children as (typeof track)[];
    const measureLabels = (width: number) => fireEvent(ruler!, 'layout', layout(20, width));
    const thumb = () => StyleSheet.flatten(screen.getByTestId('segmented-thumb').props.style);
    await fireEvent(track, 'layout', layout(48, 308));
    await measureLabels(60);
    expect(thumb()).toMatchObject({ bottom: 4, top: 4, width: 150 });

    await measureLabels(200);
    const tabs = (track.children as (typeof track)[]).slice(-options.length);
    for (const [index, tab] of tabs.entries()) await fireEvent(tab, 'layout', layout(72, 300, 4 + index * 72));
    expect(thumb()).toMatchObject({ right: 4, top: 0 });
    expect(thumb()).toHaveProperty('height');

    await measureLabels(60);
    expect(thumb()).toMatchObject({ bottom: 4, top: 4, width: 150 });
    // Not even an undefined one: Reanimated drops that on its way to the phone, so the height it
    // sent last would stay.
    expect(thumb()).not.toHaveProperty('height');
  });

  it('stands a page title on a foot made anew when the title stacks and when it goes back', async () => {
    // While it measures, Yoga reads where the foot stood last: under the tall pill of large text,
    // which left the title's row taller. A foot made anew has stood nowhere.
    await setWindow({ fontScale: 1 });
    await render(
      <ThemeProvider theme={staffTheme}>
        <PageTitle title="Today" trailing={<TextInput testID="pill" />} />
      </ThemeProvider>,
    );
    const foot = () => screen.getByTestId('pill').parent!.parent!.children[0];
    const [atFirst, pill] = [foot(), screen.getByTestId('pill')];
    expect(StyleSheet.flatten((atFirst as typeof pill).props.style)).toMatchObject({ height: 0, width: 0 });
    await setWindow({ fontScale: 3.571 });
    const stacked = foot();
    expect(stacked).not.toBe(atFirst);
    await setWindow({ fontScale: 1 });
    expect(foot()).not.toBe(stacked);
    expect(screen.getByTestId('pill')).toBe(pill);
  });
});
