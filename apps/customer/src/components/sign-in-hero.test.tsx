import { customerTheme } from '@citius/ui';
import { act, screen } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import { renderWithTheme } from '@/test/render';
import { all, type Drawn, layOut } from '@/test/touch';

import { SignInHero } from './sign-in-hero';

// The same place on every run: one is picked by chance as the app opens.
jest.mock('@/features/auth/sign-in-artwork', () => {
  const actual = jest.requireActual('@/features/auth/sign-in-artwork');
  return { ...actual, SIGN_IN_ARTWORK: [actual.HALLSTATT] };
});
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const i18n = createI18n(jest.requireActual('@/i18n/languages').languageFor('en'));
  return { useI18n: () => i18n };
});

const before = Dimensions.get('window');
const size = (window: typeof before) => act(async () => Dimensions.set({ screen: window, window }));
afterEach(() => size(before));

describe("sign-in's words on its photograph", () => {
  it.each([360, 375, 402])("keep the page's margin at the largest text, the place's name too, on a phone %i wide", async (width) => {
    await size({ ...before, fontScale: 3.1, height: 812, width });
    await renderWithTheme(<SignInHero intro="See your day-by-day plan, documents, tour manager and trip updates." />);
    const [root] = layOut([{ drawn: screen.toJSON() as unknown as Drawn, fontScale: 3.1, width }]);
    const words = all(root!).filter(({ drawn }) => drawn.type === 'Text');
    expect(words.length).toBeGreaterThan(3);
    // Where each text's words may reach: its box less the room a title's box takes past them.
    const over = words.map(({ box: [x, , wide], style }) => x + wide - ((style.paddingRight as number | undefined) ?? 0)).filter((right) => right > width - customerTheme.frame + 0.5);
    expect(over).toEqual([]);
  });
});
