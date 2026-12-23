import { ThemeProvider } from '@citius/ui';
import { act, screen } from '@testing-library/react-native';
import { Dimensions, type ImageStyle, type StyleProp, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { originalCoverUri } from '@/features/trips/cover';
import { renderWithTheme } from '@/test/render';
import { connectThemes } from '@/lib/theme';

import { DestinationCover } from './destination-cover';

const mockSession = { gate: { kind: 'staff', offline: false }, online: true };
jest.mock('@/features/gate/session', () => ({ useStaffSession: () => mockSession }));
jest.mock('expo-image', () => {
  const { createElement } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return { Image: (props: Record<string, unknown>) => createElement(View, { ...props, testID: 'cover-image' }) };
});

const bali = { path: '/images/bali.jpg', placeholder: 'L00000fQfQfQfQfQfQfQfQfQfQfQ' };
const rome = { path: '/images/rome.jpg', placeholder: 'L00000fQfQfQfQfQfQfQfQfQfQfQ' };

type ImageProps = { onError?: () => void; source: { uri: string } };
/** The full photo layer (the second image), or null when the ladder has run out. */
const fullPhoto = () => {
  const images = screen.queryAllByTestId('cover-image', { includeHiddenElements: true });
  const full = images.at(1);
  return full ? (full.props as ImageProps) : null;
};

const metrics = { frame: { height: 844, width: 390, x: 0, y: 0 }, insets: { bottom: 34, left: 0, right: 0, top: 47 } };
function Cover({ photo }: { photo: typeof bali | null }) {
  return <DestinationCover photo={photo} />;
}
const themed = (photo: typeof bali) => (
  <SafeAreaProvider initialMetrics={metrics}>
    <ThemeProvider theme={connectThemes.light}>
      <Cover photo={photo} />
    </ThemeProvider>
  </SafeAreaProvider>
);

describe('destination cover', () => {
  beforeEach(() => {
    mockSession.online = true;
  });

  it('falls back to the original, then to the preview alone, when the photo will not load', async () => {
    await renderWithTheme(<Cover photo={bali} />);
    expect(fullPhoto()?.source.uri).toContain(encodeURIComponent(bali.path));
    await act(async () => fullPhoto()?.onError?.());
    expect(fullPhoto()?.source.uri).toBe(originalCoverUri(bali.path));
    await act(async () => fullPhoto()?.onError?.());
    expect(fullPhoto()).toBeNull();
  });

  it("starts another trip's photo from the top, even after one failed", async () => {
    const view = await renderWithTheme(<Cover photo={bali} />);
    await act(async () => fullPhoto()?.onError?.());
    await act(async () => fullPhoto()?.onError?.());
    expect(fullPhoto()).toBeNull();
    await view.rerender(themed(rome));
    expect(fullPhoto()?.source.uri).toContain(encodeURIComponent(rome.path));
  });

  it('tries the photo again when signal comes back', async () => {
    mockSession.online = false;
    const view = await renderWithTheme(<Cover photo={bali} />);
    await act(async () => fullPhoto()?.onError?.());
    await act(async () => fullPhoto()?.onError?.());
    expect(fullPhoto()).toBeNull();
    mockSession.online = true;
    await view.rerender(themed(bali));
    expect(fullPhoto()?.source.uri).toContain(encodeURIComponent(bali.path));
  });

  it('draws the night poster without its planes at a large text size, so the trip name runs clear', async () => {
    type Json = { children?: (Json | string)[] | null; props: { style?: StyleProp<ImageStyle> }; type: string };
    const planeWidths = (tree: unknown) => {
      const widths: unknown[] = [];
      const walk = (node: Json | string) => {
        if (!node || typeof node === 'string') return;
        if (node.type === 'Image') widths.push(StyleSheet.flatten(node.props.style)?.width);
        node.children?.forEach(walk);
      };
      [tree as Json | Json[]].flat().forEach(walk);
      return widths;
    };
    const window = Dimensions.get('window');
    const atScale = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
    try {
      await atScale(1);
      const view = await renderWithTheme(<Cover photo={null} />);
      expect(planeWidths(view.toJSON())).toEqual([100, 80]);
      await atScale(2);
      expect(planeWidths(view.toJSON())).toEqual([]);
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });
});
