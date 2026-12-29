import { customerTheme, faces, themeForScript } from '@citius/ui';
import { contrast, over } from '@citius/ui/src/contrast-for-tests';
import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';
import { runLayout } from '@/test/run-layout';
import type { Box, Drawn } from '@/test/touch';

import { TRIP_PASS_WINDOW } from './sizes';
import { TripPass } from './trip-pass';

type Language = 'en' | 'hi';
let mockLanguage: Language = 'en';
jest.mock('@/i18n/i18n', () => ({ useI18n: () => jest.requireActual('@/i18n/create-i18n').createI18n(jest.requireActual('@/i18n/languages').languageFor(mockLanguage)) }));
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));

const FONTS = Object.fromEntries(
  Object.values(faces).flatMap(({ family, file, postScriptName, weight }) => [postScriptName, `${family} ${weight}`].map((name) => [name, `${process.cwd()}/../../${file}`]))
);
const SENTENCE = { en: /will open your trip/, hi: /इसे ऐप में खोल देगा/ };
const PADDING = 16;

const device = { screen: Dimensions.get('screen'), window: Dimensions.get('window') };
afterEach(async () => act(async () => Dimensions.set(device)));

/** The pass of a trip that is not open yet, on a phone this wide with its text at this size, for `runLayout`. */
async function pass(language: Language, width: number, fontScale: number) {
  mockLanguage = language;
  await act(async () => Dimensions.set({ screen: { ...device.screen, fontScale, width }, window: { ...device.window, fontScale, width } }));
  const view = await renderWithTheme(<TripPass trip={null} />, language === 'hi' ? themeForScript(customerTheme, 'indic') : customerTheme);
  const [found, shade] = [{ sentence: 0, window: 0 }, screen.queryByTestId('pass-shade')];
  let id = 0;
  const describe = ({ children, props, type }: Drawn): object => {
    id += 1;
    const [own, style] = [id, StyleSheet.flatten(props.style as never) as { overflow?: string }];
    if (style?.overflow === 'hidden') found.window = own;
    if (type !== 'Text') return { children: (children ?? []).filter((child) => typeof child !== 'string').map(describe), id: own, style: style ?? {} };
    const text = (children ?? []).join('');
    // A text held to some lines, or drawn no larger than so much, would be cut or left behind.
    if (SENTENCE[language].test(text)) {
      found.sentence = own;
      expect([props.numberOfLines, props.maxFontSizeMultiplier]).toEqual([undefined, undefined]);
    }
    return { id: own, maxScale: props.maxFontSizeMultiplier, style, text };
  };
  const root = { children: [describe(screen.toJSON() as unknown as Drawn)], id: 0, style: { paddingHorizontal: customerTheme.frame, width } };
  const wash = shade && (StyleSheet.flatten(shade.props.style) as { backgroundColor: string }).backgroundColor;
  await view.unmount();
  return { found, tree: { fontScale, root, width }, wash };
}

const PHONES = (['en', 'hi'] as const).flatMap((language) => [320, 360, 390, 430].map((width) => ({ language, width })));

describe('the pass of a trip that is not open yet', () => {
  it('has room for its whole sentence at every text size, in English and Hindi, and at the usual size is as it was', async () => {
    const passes = [];
    for (const { language, width } of PHONES) for (const fontScale of [1, 1.12, 1.35, 1.65, 2, 2.35, 3.12]) passes.push({ fontScale, language, width, ...(await pass(language, width, fontScale)) });
    const boxes = runLayout<Record<string, Box>[]>({ fonts: FONTS, trees: passes.map(({ tree }) => tree) });
    let grown = 0;
    for (const [index, { fontScale, found, language, width }] of passes.entries()) {
      const [, top, , height] = boxes[index]![found.window]!;
      const [, from, , tall] = boxes[index]![found.sentence]!;
      const phone = { fontScale, language, width };
      // Boxes end on whole points here, so each may be one off.
      expect({ ...phone, over: Math.max(0, top + PADDING - 1 - from), under: Math.max(0, from + tall + PADDING - 1 - top - height) }).toEqual({ ...phone, over: 0, under: 0 });
      expect(height).toBeGreaterThanOrEqual(TRIP_PASS_WINDOW);
      if (fontScale === 1) expect({ ...phone, foot: top + height - from - tall, height }).toEqual({ ...phone, foot: PADDING, height: TRIP_PASS_WINDOW });
      if (height > TRIP_PASS_WINDOW) grown += 1;
    }
    expect(grown).toBeGreaterThan(20);
  });

  it('is darkened under larger words, so they read at 4.5:1 over the lightest picture there could be, and not at the usual size', async () => {
    expect((await pass('en', 390, 1)).wash).toBeNull();
    for (const fontScale of [1.12, 2, 3.12]) {
      const { wash } = await pass('en', 320, fontScale);
      expect(contrast(customerTheme.color.onNavy, over(wash!, '#ffffff'))).toBeGreaterThanOrEqual(4.5);
    }
  });
});
