import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { TodayAccessory } from './today-accessory';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://example.com' }));
jest.mock('expo-router/native-tabs', () => ({ NativeTabs: { BottomAccessory: { usePlacement: () => 'regular' } } }));

const props = { heading: 'Kashmir · Today', inline: 'Kashmir · Today: Gulmarg gondola', label: 'Kashmir, Today: Gulmarg gondola. Open the trip', line: 'Gulmarg gondola', live: true, onPress: jest.fn() };
const photo = { path: '/images/kashmir.jpg', placeholder: 'LKO2?U%2Tw=w]~RBVZRi};RPxuwH' };

type Walk = { children?: (Walk | string)[] | null; props: Record<string, unknown>; type: string };
/** Each image in the tree with the view that holds it. */
const images = (node: Walk | string | null, parent: Walk | null = null): { image: Walk; parent: Walk | null }[] => {
  if (!node || typeof node === 'string') return [];
  const here = node.type === 'Image' ? [{ image: node, parent }] : [];
  return [...here, ...(node.children ?? []).flatMap((child) => images(child, node))];
};
const box = (node: Walk | null) => StyleSheet.flatten(node?.props.style as never) as { height?: number; width?: number };

describe('the today accessory', () => {
  const window = Dimensions.get('window');
  beforeAll(async () => {
    await act(async () => Dimensions.set({ screen: { ...window, fontScale: 1 }, window: { ...window, fontScale: 1 } }));
  });
  afterAll(async () => {
    await act(async () => Dimensions.set({ screen: window, window }));
  });

  it('reads "Kashmir · Today" over today\'s stop', async () => {
    await renderWithTheme(<TodayAccessory cover={photo} {...props} />);
    expect(screen.getByText('Kashmir · Today')).toBeOnTheScreen();
    expect(screen.getByText('Gulmarg gondola')).toBeOnTheScreen();
  });

  it('sets the destination 17/21 and the stop 15/19', async () => {
    await renderWithTheme(<TodayAccessory cover={null} {...props} />);
    const size = (words: string) => {
      const { fontSize, lineHeight } = StyleSheet.flatten(screen.getByText(words).props.style);
      return `${fontSize}/${lineHeight}`;
    };
    expect([size('Kashmir · Today'), size('Gulmarg gondola')]).toEqual(['17/21', '15/19']);
  });

  it('draws its 34 pt thumbnail from the 96 px preview Journeys keeps, not a full photo', async () => {
    await renderWithTheme(<TodayAccessory cover={photo} {...props} />);
    const source = screen.getByTestId('accessory-photo', { includeHiddenElements: true }).props.source as { uri: string } | { uri: string }[];
    const uri = Array.isArray(source) ? source[0]?.uri : source.uri;
    expect(uri).toContain('&w=96&');
  });

  it('with no photo, draws the night with the plane inside the thumbnail', async () => {
    const view = await renderWithTheme(<TodayAccessory cover={null} {...props} />);
    const drawn = images(view.toJSON() as Walk);
    // Only the plane mark: the poster's own 200 pt planes are left out at this size.
    expect(drawn).toHaveLength(1);
    const glyph = box(drawn[0]?.parent ?? null);
    expect(glyph.height).toBe(12);
    expect(glyph.width).toBeLessThan(34);
  });
});
