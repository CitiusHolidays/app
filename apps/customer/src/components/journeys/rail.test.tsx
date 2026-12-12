import type { TripSummary } from '@citius/backend/customer';
import { screen } from '@testing-library/react-native';
import { customerTheme, space } from '@citius/ui';
import { Dimensions, type StyleProp, StyleSheet, type ViewStyle } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { JourneyRail, RAIL_SHADOW_ROOM } from './rail';
import { cardSizes } from './sizes';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://example.com' }));
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const i18n = createI18n(languageFor('en'));
  return { useI18n: () => i18n };
});

const trip = (tripId: string, destination: string): TripSummary => ({
  cover: null,
  destination,
  groupCode: null,
  groupName: 'Synthetic group',
  jobCode: 'JC-1',
  minorCount: 0,
  phase: 'upcoming',
  role: 'traveller',
  travelEndDate: '2026-11-20',
  travelStartDate: '2026-11-15',
  travellerName: 'Asha Testguest',
  tripId,
});

describe('a rail of cards', () => {
  it('leaves room under its cards for their shadow, without moving what follows', async () => {
    const rail = { headless: false, section: 'upcoming', trips: [trip('t1', 'Bali'), trip('t2', 'Kyoto')] } as const;
    await renderWithTheme(<JourneyRail firstOrdinal={1} now={new Date(2026, 10, 3).getTime()} onOpen={jest.fn()} onPressIn={jest.fn()} rail={rail as never} />);
    const { height, width } = Dimensions.get('window');
    const cards = cardSizes(width - customerTheme.frame * 2, height, Dimensions.get('window').fontScale).rail;
    // FlashList hands the testID to its scroll view, inside the box that takes the style.
    type Box = { parent: Box | null; props: { style?: StyleProp<ViewStyle> } };
    let node: Box | null = screen.getByTestId('rail-list') as unknown as Box;
    while (node && StyleSheet.flatten(node.props.style)?.height === undefined) node = node.parent;
    const style = StyleSheet.flatten(node?.props.style) as { height: number; marginBottom: number };
    // Taller than its cards by the shadow's room, and pulled back up by it past the rail's spacing.
    expect(style.height).toBe(cards + RAIL_SHADOW_ROOM);
    expect(style.height + style.marginBottom).toBe(cards + space.lg);
  });
});
