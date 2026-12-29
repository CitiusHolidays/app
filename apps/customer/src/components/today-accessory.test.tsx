import { type AppTheme, customerDarkTheme, customerTheme, themeForScript } from '@citius/ui';
import { contrast } from '@citius/ui/src/contrast-for-tests';
import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { TodayAccessory } from './today-accessory';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://example.com' }));
let mockPlacement = 'regular';
jest.mock('expo-router/native-tabs', () => ({ NativeTabs: { BottomAccessory: { usePlacement: () => mockPlacement } } }));

const props = { at: 'at 10:15', heading: 'Kashmir, today', inline: 'Kashmir · Gulmarg gondola', label: 'Kashmir, Today: Gulmarg gondola. Open the trip', line: 'Gulmarg gondola', onPress: jest.fn() };
const photo = { path: '/images/kashmir.jpg', placeholder: 'LKO2?U%2Tw=w]~RBVZRi};RPxuwH' };

describe('the today accessory', () => {
  const window = Dimensions.get('window');
  beforeAll(async () => {
    await act(async () => Dimensions.set({ screen: { ...window, fontScale: 1 }, window: { ...window, fontScale: 1 } }));
  });
  afterAll(async () => {
    await act(async () => Dimensions.set({ screen: window, window }));
  });

  it('reads "Kashmir, today" over the stop and its time', async () => {
    await renderWithTheme(<TodayAccessory cover={photo} {...props} />);
    expect(screen.getByText('Kashmir, today')).toBeOnTheScreen();
    expect(screen.getByText('Gulmarg gondola')).toBeOnTheScreen();
    expect(screen.getByText('at 10:15')).toBeOnTheScreen();
  });

  it('sets the destination 17/21 and the stop 15/19', async () => {
    await renderWithTheme(<TodayAccessory cover={null} {...props} />);
    const size = (words: string) => {
      const { fontSize, lineHeight } = StyleSheet.flatten(screen.getByText(words).props.style);
      return `${fontSize}/${lineHeight}`;
    };
    expect([size('Kashmir, today'), size('Gulmarg gondola')]).toEqual(['17/21', '15/19']);
  });

  it.each([
    ['day', customerTheme],
    ['night', customerDarkTheme],
  ])('holds every word at 4.5:1 on its own solid ground, whatever is behind the bar, by %s', async (_name, theme) => {
    for (const placement of ['regular', 'inline']) {
      mockPlacement = placement;
      const view = await renderWithTheme(<TodayAccessory cover={null} {...props} />, theme);
      let node = screen.getByText('at 10:15').parent;
      while (node && !StyleSheet.flatten(node.props.style)?.backgroundColor) node = node.parent;
      const { backgroundColor, flex } = StyleSheet.flatten(node?.props.style);
      const ground = backgroundColor as string;
      // As tall as the bar, so no glass is left above or below the words.
      expect(flex).toBe(1);
      // Six digits: nothing shows through it.
      expect(ground).toMatch(/^#[0-9a-f]{6}$/i);
      for (const words of placement === 'regular' ? ['Kashmir, today', 'Gulmarg gondola', 'at 10:15'] : [props.inline, 'at 10:15']) {
        expect(contrast(StyleSheet.flatten(screen.getByText(words).props.style).color as string, ground)).toBeGreaterThanOrEqual(4.5);
      }
      await view.unmount();
    }
    mockPlacement = 'regular';
  });

  it.each(['regular', 'inline'])('gives up the end of a long name before any of the time (%s)', async (placement) => {
    mockPlacement = placement;
    const name = 'Gulmarg gondola to Kongdoori and the meadow above it';
    await renderWithTheme(<TodayAccessory cover={null} {...props} inline={name} line={name} />);
    // How a row shares its width: the box of the words gives way, the box of the time does not.
    const shrinks = (words: string) => {
      let node = screen.getByText(words).parent;
      while (node && StyleSheet.flatten(node.props.style)?.flexShrink === undefined) node = node.parent;
      return StyleSheet.flatten(node?.props.style)?.flexShrink;
    };
    expect({ name: shrinks(name), time: shrinks('at 10:15') }).toEqual({ name: 1, time: 0 });
    mockPlacement = 'regular';
  });

  it('draws its little window from the 96 px preview Journeys keeps, not a full photo', async () => {
    await renderWithTheme(<TodayAccessory cover={photo} {...props} />);
    const source = screen.getByTestId('accessory-photo', { includeHiddenElements: true }).props.source as { uri: string } | { uri: string }[];
    const uri = Array.isArray(source) ? source[0]?.uri : source.uri;
    expect(uri).toContain('&w=96&');
  });

  it("with no photo, shows the drawn sky through the window, as the trip's own window does", async () => {
    await renderWithTheme(<TodayAccessory cover={null} {...props} />);
    expect(screen.queryByTestId('accessory-photo', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByTestId('drawn-sky', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('keeps its two lines only while the bar is tall enough for them, so for less of the text sizes in Hindi', async () => {
    const hindi = themeForScript(customerTheme, 'indic');
    const lines = async (theme: AppTheme, fontScale: number) => {
      await act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
      const view = await renderWithTheme(<TodayAccessory cover={null} {...props} />, theme);
      const heights = ['Kashmir, today', 'Gulmarg gondola'].flatMap((words) => screen.queryAllByText(words)).map((text) => StyleSheet.flatten(text.props.style).lineHeight as number);
      await view.unmount();
      expect(heights.reduce((sum, height) => sum + height, 0) * fontScale).toBeLessThanOrEqual(48);
      return heights.length;
    };
    expect([await lines(customerTheme, 1), await lines(customerTheme, 1.2), await lines(customerTheme, 1.3)]).toEqual([2, 2, 1]);
    expect([await lines(hindi, 1), await lines(hindi, 1.12), await lines(hindi, 1.2)]).toEqual([2, 1, 1]);
    await act(async () => Dimensions.set({ screen: { ...window, fontScale: 1 }, window: { ...window, fontScale: 1 } }));
  });

  it('says only whose day it is at a large text size, where a stop would be cut short', async () => {
    await act(async () => Dimensions.set({ screen: { ...window, fontScale: 2 }, window: { ...window, fontScale: 2 } }));
    await renderWithTheme(<TodayAccessory cover={photo} {...props} />);
    expect(screen.getByText('Kashmir, today')).toBeOnTheScreen();
    expect(screen.queryByText(/gondola/)).toBeNull();
    await act(async () => Dimensions.set({ screen: { ...window, fontScale: 1 }, window: { ...window, fontScale: 1 } }));
  });
});
