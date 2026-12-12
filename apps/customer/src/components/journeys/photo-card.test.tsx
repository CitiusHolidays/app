import type { TripSummary } from '@citius/backend/customer';
import { customerTheme } from '@citius/ui';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { Dimensions, type StyleProp, StyleSheet, type ViewStyle } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { flightMotion, hiddenTrip } from './flight';
import { PhotoCard } from './photo-card';
import { cardSizes } from './sizes';

jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://example.com' }));
jest.mock('@/components/destination-cover', () => ({ DestinationCover: () => null }));
jest.mock('@/i18n/i18n', () => {
  const { en } = jest.requireActual('@/i18n/locales/en');
  const fill = (text: string, vars: Record<string, string | number>) =>
    text.replace(/\{(\w+)\}/g, (_match: string, name: string) => String(vars[name] ?? ''));
  const t = (key: string, vars: Record<string, string | number> = {}) => fill(en[key] as string, vars);
  const tn = (key: string, count: number) => fill(en[`${key}_${count === 1 ? 'one' : 'other'}`] as string, { count });
  return { useI18n: () => ({ dayRange: () => '15–20 Nov', t, tn }) };
});

const trip: TripSummary = {
  cover: null,
  destination: 'Bali',
  groupCode: 'B01',
  groupName: 'Synthetic group',
  jobCode: 'JC-1',
  minorCount: 1,
  phase: 'upcoming',
  role: 'traveller',
  travelEndDate: '2026-11-20',
  travelStartDate: '2026-11-15',
  travellerName: 'Asha Testguest',
  tripId: 't1',
};

const now = new Date(2026, 10, 3, 10).getTime();
const card = (summary: TripSummary) => <PhotoCard height={300} now={now} onOpen={jest.fn()} trip={summary} width={350} />;

describe('photo card', () => {
  afterEach(() => {
    hiddenTrip.set('');
    flightMotion.homeward.set(false);
  });

  it("shows the children beside the traveller's face, and the group as an outlined chip", async () => {
    await renderWithTheme(card(trip));
    expect(screen.getByText('With 1 child')).toBeOnTheScreen();
    expect(screen.getByText('Group B01')).toBeOnTheScreen();
    expect(screen.getByText('AT', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('shows a long destination in full, a size down, at every text size (round 2: titles never cut)', async () => {
    const long = 'Thiruvananthapuram and the Kerala Backwaters';
    const window = Dimensions.get('window');
    try {
      for (const fontScale of [1, 3.1]) {
        await act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
        await renderWithTheme(card({ ...trip, destination: long }));
        const title = screen.getByText(long);
        expect(title.props.numberOfLines).toBeUndefined();
        expect(StyleSheet.flatten(title.props.style)).toMatchObject({ fontSize: customerTheme.type.display.fontSize });
      }
      await renderWithTheme(card(trip));
      expect(StyleSheet.flatten(screen.getByText('Bali').props.style)).toMatchObject({ fontSize: customerTheme.type.poster.fontSize });
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });

  it('stops the destination growing at 1.2 times, so a one-word name never breaks mid-word at the largest sizes (round 2: "Rishikes / h")', async () => {
    await renderWithTheme(card({ ...trip, destination: 'Rishikesh' }));
    expect(screen.getByText('Rishikesh').props.maxFontSizeMultiplier).toBe(1.2);
  });

  it('puts the group chip under the party at a large text size, so neither is cut short', async () => {
    type Node = { parent: Node | null; props: { style?: StyleProp<ViewStyle> } };
    const footOf = () => {
      let node: Node | null = screen.getByText('With 1 child') as unknown as Node;
      while (node && StyleSheet.flatten(node.props.style)?.justifyContent !== 'space-between') node = node.parent;
      return StyleSheet.flatten(node?.props.style);
    };
    const window = Dimensions.get('window');
    const atScale = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
    try {
      await atScale(1);
      await renderWithTheme(card(trip));
      expect(footOf()?.flexDirection).toBe('row');
      await atScale(2);
      expect(footOf()?.flexDirection).toBe('column');
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });

  it('darkens under its own type block, from the title down, so the darkening rises with the text size', async () => {
    type Stop = { color: string; positions: string[] };
    const window = Dimensions.get('window');
    const atScale = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
    try {
      for (const fontScale of [1, 3.1]) {
        await atScale(fontScale);
        await renderWithTheme(card(trip));
        const under = screen.getByTestId('text-scrim', { includeHiddenElements: true });
        // The block it darkens holds the title, and is dark enough for white type from its first line.
        expect(within(under.parent as never).getByText('Bali')).toBeOnTheScreen();
        const style = StyleSheet.flatten(under.props.style) as { backgroundImage: { colorStops: Stop[] }[]; top: number };
        expect(style.top).toBe(0);
        expect(style.backgroundImage[0]?.colorStops[0]?.color).toBe(customerTheme.color.scrimTitle);
      }
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });

  it('grows its card on up to the largest text size, where the dates and party still grow', () => {
    expect(cardSizes(362, 874, 3.1).rail).toBeGreaterThan(cardSizes(362, 874, 2).rail + 120);
    expect(cardSizes(362, 874, 1).rail).toBe(410);
    expect(cardSizes(362, 874, 2).rail).toBe(610);
  });

  it('still says who travels when the trip names no traveller and no group', async () => {
    await renderWithTheme(card({ ...trip, groupCode: null, travellerName: null }));
    expect(screen.getByText('With 1 child')).toBeOnTheScreen();
  });

  it('names the traveller beside their face when no children travel with them', async () => {
    await renderWithTheme(card({ ...trip, minorCount: 0 }));
    expect(screen.getByText('You: Asha Testguest')).toBeOnTheScreen();
  });

  it('draws a trip under way as one segment per day, the days gone lit', async () => {
    await renderWithTheme(<PhotoCard height={300} now={new Date(2026, 10, 17, 10).getTime()} onOpen={jest.fn()} trip={trip} width={350} />);
    expect(screen.getByTestId('trip-progress-segments').children).toHaveLength(6);
  });

  it('leaves the group out when there is none, or the trip was saved before groups existed', async () => {
    const { groupCode: _dropped, ...savedByOlderBuild } = trip;
    for (const summary of [{ ...trip, groupCode: null }, savedByOlderBuild]) {
      await renderWithTheme(card(summary));
      expect(screen.queryByText(/Group B01/)).toBeNull();
      expect(screen.getByText('With 1 child')).toBeOnTheScreen();
    }
  });

  it('reads as one button with the destination, dates and countdown', async () => {
    await renderWithTheme(card(trip));
    expect(screen.getByRole('button', { name: 'Bali, 15–20 Nov · 5 nights, Starts in 12 days, Synthetic group, You: Asha Testguest, With 1 child, Group B01' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Starts in 12 days')).toBeOnTheScreen();
  });

  it('starts the trip photo as soon as a finger is on the card', async () => {
    const onPressIn = jest.fn();
    await renderWithTheme(<PhotoCard height={300} now={now} onOpen={jest.fn()} onPressIn={onPressIn} trip={trip} width={350} />);
    await fireEvent(screen.getByRole('button'), 'pressIn');
    expect(onPressIn).toHaveBeenCalledWith(trip);
  });

  const opacities = () => {
    const found = [];
    for (let node = screen.getByText('Bali') as { parent: unknown; props: { style?: unknown } } | null; node; node = node.parent as typeof node) {
      found.push(StyleSheet.flatten(node.props.style as never)?.opacity);
    }
    return found;
  };

  it('hides while its photo is flying into the trip, so it is never drawn twice', async () => {
    hiddenTrip.set('t1');
    await renderWithTheme(card(trip));
    expect(opacities()).toContain(0);
  });

  it('stays hidden while its photo flies home into it, as a rail card', async () => {
    hiddenTrip.set('t1');
    flightMotion.homeward.set(true);
    await renderWithTheme(card(trip));
    expect(opacities()).toContain(0);
  });
});
