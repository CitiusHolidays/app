import { customerDarkTheme, customerTheme, themeForScript, ThemeProvider } from '@citius/ui';
import { act, render, renderHook, screen } from '@testing-library/react-native';
import { isLargeText } from '@citius/ui/src/text-size';
import type { ReactNode } from 'react';
import { AccessibilityInfo, Dimensions, View } from 'react-native';

import { inMegabytes } from '@/features/map/piece-words';
import type { PieceState } from '@/features/map/trip-piece';
import { all, type Drawn, layOut, wordsOf } from '@/test/touch';

import { MapPiece, useFootHeight } from './map-piece';

let mockLanguage: 'en' | 'hi' = 'en';
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const both = { en: createI18n(languageFor('en')), hi: createI18n(languageFor('hi')) };
  return { useI18n: () => both[mockLanguage] };
});

const before = Dimensions.get('window');
const atPhone = (width: number, fontScale: number) => act(async () => Dimensions.set({ screen: { ...before, fontScale, width }, window: { ...before, fontScale, width } }));
afterAll(() => act(async () => Dimensions.set({ screen: before, window: before })));

const piece = (state: PieceState, bytes: number | null = 12_400_000, save = jest.fn()) => ({ bytes, save, state });
const drawn = (state: PieceState, { dark = false, low = false, needs = false, room = 217 } = {}) => (
  <ThemeProvider theme={themeForScript(dark ? customerDarkTheme : customerTheme, mockLanguage === 'hi' ? 'indic' : 'latin')}>
    <View style={{ flexDirection: 'row', width: room }}>
      <MapPiece low={low} needs={needs} online piece={piece(state)} />
    </View>
  </ThemeProvider>
);

describe('the words on the map’s copy', () => {
  it.each(['en', 'hi'] as const)('fit in every state, on every phone and at every text size (%s)', async (language) => {
    mockLanguage = language;
    const pictures: { drawn: Drawn; fontScale: number; foot: number; room: number; width: number }[] = [];
    for (const width of [320, 360, 402, 440]) {
      for (const fontScale of [1, 1.3, 1.5, 2, 3.1]) {
        await atPhone(width, fontScale);
        const low = isLargeText(fontScale, width);
        // The row, less its edges, the credit (`plan-screen.test.tsx` has them side by side) and the gap before it.
        const room = width - customerTheme.frame * 2 + 8 - 4 - 12 - 129 - 8;
        const { result } = await renderHook(() => useFootHeight(low), { wrapper: ({ children }: { children: ReactNode }) => <ThemeProvider theme={themeForScript(customerTheme, language === 'hi' ? 'indic' : 'latin')}>{children}</ThemeProvider> });
        const foot = result.current;
        for (const state of ['ready', 'saving', 'failed', 'refused', 'saved'] as const) {
          const { unmount } = await render(drawn(state, { low, room }));
          pictures.push({ drawn: screen.toJSON() as unknown as Drawn, fontScale, foot, room, width });
          await unmount();
        }
        const { unmount } = await render(drawn('ready', { low, needs: true, room }));
        pictures.push({ drawn: screen.toJSON() as unknown as Drawn, fontScale, foot, room, width });
        await unmount();
      }
    }
    // As drawn, and with no limit on its lines: the same height is a text that is all there.
    const free = (one: Drawn): Drawn => ({ ...one, children: one.children?.map((child) => (typeof child === 'string' ? child : free(child))) ?? null, props: { ...one.props, numberOfLines: undefined } });
    const roots = layOut(pictures);
    const whole = layOut(pictures.map((picture) => ({ ...picture, drawn: free(picture.drawn) })));
    const cut = roots.flatMap((root, index) => {
      const { foot, fontScale, room, width } = pictures[index]!;
      const texts = (from: typeof root) => all(from).filter(({ drawn: { type } }) => type === 'Text');
      const words = all(root).find(({ drawn: { props } }) => props.testID === 'map-piece')!;
      const every = texts(whole[index]!);
      const short = texts(root).filter(({ box }, at) => box[3] !== every[at]!.box[3]);
      const fits = short.length === 0 && words.box[3] <= foot && words.box[0] + words.box[2] <= room;
      return fits ? [] : [`${wordsOf(root.drawn)} ${width} at ${fontScale}: ${words.box.join()} of ${room} by ${foot}, cut: ${short.map((one) => wordsOf(one.drawn)).join()}`];
    });
    expect(cut).toEqual([]);
  });

  it('are told aloud as they change only to who asked for the map', async () => {
    mockLanguage = 'en';
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    // It comes by itself.
    const { rerender, unmount } = await render(drawn('saving'));
    await rerender(drawn('saved'));
    expect(say).not.toHaveBeenCalled();
    await unmount();
    const { rerender: again } = await render(drawn('ready'));
    await act(async () => screen.getByRole('button', { name: 'Save map, 12 MB' }).props.onClick?.({ nativeEvent: {}, persist: () => undefined, stopPropagation: () => undefined }));
    await again(drawn('saving'));
    await again(drawn('failed'));
    await again(drawn('saving'));
    await again(drawn('saved'));
    expect(say.mock.calls.map(([words]) => words)).toEqual(['Saving map…', 'Map not saved', 'Saving map…', 'The map works without internet']);
    say.mockRestore();
  });

  it('offer no other try when the server gives no more today, and say aloud that it is not saved', async () => {
    mockLanguage = 'en';
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const { rerender } = await render(drawn('ready'));
    await act(async () => screen.getByRole('button', { name: 'Save map, 12 MB' }).props.onClick?.({ nativeEvent: {}, persist: () => undefined, stopPropagation: () => undefined }));
    await rerender(drawn('refused'));
    expect(screen.getByText('Map not saved')).toBeOnTheScreen();
    expect(screen.queryByRole('button')).toBeNull();
    expect(say.mock.calls).toEqual([['Map not saved']]);
    say.mockRestore();
  });

  it('say a size as the phone does', () => {
    expect([20_000, 940_000, 6_640_000, 9_960_000, 12_400_000].map((bytes) => inMegabytes(bytes))).toEqual(['0.1', '0.9', '6.6', '10', '12']);
  });
});
