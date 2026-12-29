import type { TripSummary } from '@citius/backend/customer';
import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { makeMutable } from 'react-native-reanimated';

import { seedTrips } from '@/specimens/seed';
import { renderWithTheme } from '@/test/render';

import { PosterHero } from './poster-hero';

jest.mock('./hero-photo', () => ({ HeroPhoto: () => null }));
jest.mock('@/components/round-button', () => ({ RoundBackButton: () => null }));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
jest.mock('@/i18n/i18n', () => {
  const i18n = jest.requireActual('@/i18n/create-i18n').createI18n(jest.requireActual('@/i18n/languages').languageFor('en'));
  return { useI18n: () => i18n };
});

const now = new Date(2026, 11, 11).getTime();
const trip = (seedTrips('trips', now) as TripSummary[]).find(({ tripId }) => tripId === 'seed-kashmir')!;
const show = (rise?: ReturnType<typeof makeMutable<number>>) => renderWithTheme(<PosterHero chips={['Asha']} height={700} now={now} party={['Asha Rao']} rise={rise} scrollY={makeMutable(0)} trip={trip} />);
/** How far down each thing that moves stands. */
function lowered() {
  const found: number[] = [];
  const visit = (node: ReturnType<typeof screen.toJSON>) => {
    if (!node || typeof node === 'string') return;
    if (Array.isArray(node)) return node.forEach((item) => visit(item));
    const { transform } = (StyleSheet.flatten(node.props.style) ?? {}) as { transform?: { translateY?: number }[] };
    // A title's own box is moved in its line on iOS (`displayRoom`); that is not the rising.
    if (node.type !== 'Text' && Array.isArray(transform) && transform[0]?.translateY !== undefined) found.push(transform[0].translateY);
    node.children?.forEach((item) => visit(item as never));
  };
  visit(screen.toJSON());
  return found;
}

describe('the place’s name under its pill', () => {
  it.each([
    [false, 8],
    [true, 16],
  ])('stands clear of it (large text %s: %s points)', async (large, gap) => {
    await renderWithTheme(<PosterHero chips={[]} height={700} large={large} now={now} party={[]} scrollY={makeMutable(0)} trip={trip} />);
    expect(StyleSheet.flatten(screen.getByRole('header', { name: /^Kashmir/ }).props.style)).toMatchObject({ paddingTop: gap });
  });
});

describe('the trip header’s words', () => {
  it('have nothing around them and stand still when the trip did not come through its window', async () => {
    await show();
    expect(lowered()).toEqual([]);
  });

  it('rise into place one after the other as the opening ends, and are home when it is', async () => {
    await show(makeMutable(0.8));
    const on = lowered();
    expect(on).toHaveLength(4);
    expect([...on].sort((a, b) => a - b)).toEqual(on);
    expect(on[0]).toBeGreaterThan(0);
    await show(makeMutable(1));
    expect(lowered().every((down) => down === 0)).toBe(true);
  });

  it('say how far down the header they start, for the disc under Back', async () => {
    const wordsTop = makeMutable(0);
    await renderWithTheme(<PosterHero chips={['Asha']} height={700} now={now} party={['Asha Rao']} scrollY={makeMutable(0)} trip={trip} wordsTop={wordsTop} />);
    let block = screen.getByRole('header', { name: /Kashmir/ }).parent;
    while (block && typeof block.props.onLayout !== 'function') block = block.parent;
    block?.props.onLayout({ nativeEvent: { layout: { height: 200, width: 300, x: 0, y: 431 } } });
    expect(wordsTop.get()).toBe(431);
  });
});
