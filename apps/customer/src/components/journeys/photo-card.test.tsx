import type { TripSummary } from '@citius/backend/customer';
import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { renderWithTheme } from '@/test/render';

import { flightMotion, hiddenTrip } from './flight';
import { PhotoCard } from './photo-card';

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

  it("shows the traveller's own name, group and children as chips", async () => {
    await renderWithTheme(card(trip));
    expect(screen.getByText('You: Asha Testguest')).toBeOnTheScreen();
    expect(screen.getByText('Group B01')).toBeOnTheScreen();
    expect(screen.getByText('With 1 child')).toBeOnTheScreen();
  });

  it('leaves the group out when there is none, or the trip was saved before groups existed', async () => {
    const { groupCode: _dropped, ...savedByOlderBuild } = trip;
    for (const summary of [{ ...trip, groupCode: null }, savedByOlderBuild]) {
      await renderWithTheme(card(summary));
      expect(screen.queryByText(/Group B01/)).toBeNull();
      expect(screen.getByText('You: Asha Testguest')).toBeOnTheScreen();
    }
  });

  it('reads as one button with the destination, dates and countdown', async () => {
    await renderWithTheme(card(trip));
    expect(screen.getByRole('button', { name: 'Bali, 15–20 Nov · 5 nights, Starts in 12 days, Synthetic group' })).toBeOnTheScreen();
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
