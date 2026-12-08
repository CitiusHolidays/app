import type { TripDetail, TripSummary } from '@citius/backend/customer';
import { act, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { TripFacts } from './trip-facts';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://example.com' }));
jest.mock('@/i18n/i18n', () => {
  const { en } = jest.requireActual('@/i18n/locales/en');
  return { useI18n: () => ({ t: (key: string) => en[key] as string }) };
});

const trip = { groupCode: 'BALI-NOV-26', minorCount: 2, travelEndDate: '2026-11-20', travelStartDate: '2026-11-15' } as unknown as TripSummary;
const window = Dimensions.get('window');
const textSize = (fontScale: number) =>
  act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));

afterEach(async () => {
  await textSize(window.fontScale);
});

describe('trip facts (C-M7)', () => {
  it('sits three to a row at the default size', async () => {
    await textSize(1);
    await renderWithTheme(<TripFacts detail={undefined as TripDetail | undefined} trip={trip} />);
    const strip = screen.getByLabelText('3 Travellers').parent;
    expect(StyleSheet.flatten(strip?.props.style)).toMatchObject({ flexDirection: 'row' });
  });

  it('puts one fact to a line at the largest sizes, every word whole and never cut to "Tr…"', async () => {
    await textSize(3.1);
    await renderWithTheme(<TripFacts detail={undefined as TripDetail | undefined} trip={trip} />);
    const strip = screen.getByLabelText('3 Travellers').parent;
    expect(StyleSheet.flatten(strip?.props.style).flexDirection).toBeUndefined();
    for (const word of ['Travellers', 'BALI-NOV-26']) expect(screen.getByText(word).props.numberOfLines).toBeUndefined();
  });
});
