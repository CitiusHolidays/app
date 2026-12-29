import type { TripDetail } from '@citius/backend/customer';
import { act, screen } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import { seedDetail } from '@/specimens/seed';
import { renderWithTheme } from '@/test/render';

import { TripSheet } from './sheet';

jest.mock('@/features/map/use-trip-map', () => ({}));
jest.mock('@/lib/env', () => ({ WEBSITE_URL: 'https://www.citiusholidays.com' }));
// Each place says its name and the trip it was given.
jest.mock('./sheet-places', () => {
  const { Text } = jest.requireActual('react-native');
  const place = (name: string) =>
    function Place({ detail }: { detail: TripDetail }) {
      return <Text>{`${name} ${detail.trip.tripId}`}</Text>;
    };
  return { AboutPlace: place('about'), ChecklistPlace: place('checklist'), DocumentsPlace: place('documents'), FeedbackPlace: place('feedback'), TravelPlace: place('travel') };
});
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/components/family-card', () => ({ FamilyCard: () => null }));
jest.mock('@/specimens/use-specimen', () => ({ useUpNextMaterial: () => 'raised' }));
jest.mock('@/i18n/i18n', () => {
  const { createI18n } = jest.requireActual('@/i18n/create-i18n');
  const { languageFor } = jest.requireActual('@/i18n/languages');
  const i18n = createI18n(languageFor('en'));
  return { useI18n: () => i18n };
});

const TODAY = new Date(2026, 11, 11).getTime();
const show = (id: string, change: (detail: TripDetail) => TripDetail = (detail) => detail) =>
  renderWithTheme(<TripSheet detail={change(seedDetail(id, TODAY)!)} live now={TODAY} offline={false} savedAt={null} tripId={id} />);

/** The order of these words down the page. */
function order(...words: (string | RegExp)[]) {
  const page = JSON.stringify(screen.toJSON());
  return words.map((word) => page.search(word));
}
const rising = (places: number[]) => places.every((place, index) => place >= 0 && (index === 0 || place > places[index - 1]!));

describe("the trip's sheet", () => {
  it('keeps the places for the checklist and the destination in their order', async () => {
    await show('seed-planAhead');
    expect(rising(order('Up next', 'checklist seed-planAhead', 'Day-by-day plan', 'travel seed-planAhead', 'about seed-planAhead', 'Who to call', '"Updates"', 'documents seed-planAhead'))).toBe(true);
    expect(screen.queryByText(/^feedback/)).toBeNull();
  });

  it("asks how the trip was in Up next's place, only once it is over", async () => {
    await show('seed-planDone');
    expect(rising(order('feedback seed-planDone', 'checklist seed-planDone', 'Day-by-day plan'))).toBe(true);
    expect(screen.queryByTestId('up-next')).toBeNull();
  });

  it('says what changed in the plan, and nothing when the server sends no note', async () => {
    const view = await show('seed-planToday');
    expect(screen.getByText('The gondola moved from 09:30 to 10:15.')).toBeOnTheScreen();
    expect(screen.queryByText(/Version/)).toBeNull();
    await view.unmount();
    await show('seed-planToday', (detail) => ({ ...detail, plan: { ...detail.plan!, changeNote: null } }));
    expect(screen.queryByText(/^The gondola moved/)).toBeNull();
  });

  it('lets what follows and the date wrap at a large text size', async () => {
    const window = Dimensions.get('window');
    const scale = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
    try {
      await scale(1);
      await show('seed-planLate');
      expect(screen.getByText(/^Then: /).props.numberOfLines).toBe(1);
      await scale(3);
      expect(screen.getByText(/^Then: /).props.numberOfLines).toBeUndefined();
    } finally {
      await scale(window.fontScale);
    }
  });
});
